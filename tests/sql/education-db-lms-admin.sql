-- Disposable-only LMS admin scope checks. Roll back all synthetic state.
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
SELECT set_config('lms.admin.course',public.education_lms_create('LMS admin test','Disposable','[{"title":"One","body":"Read this.","minutes":5}]'::jsonb)::text,true);
SELECT public.education_lms_request(current_setting('lms.admin.course')::uuid);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_admin_published(NULL)$q$);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_admin_enrollment(current_setting('lms.admin.course')::uuid,'00000000-0000-4000-8000-000000000004')$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
SELECT public.education_lms_review(current_setting('lms.admin.course')::uuid,true);
DO $$ DECLARE c uuid:=current_setting('lms.admin.course')::uuid; s uuid:='00000000-0000-4000-8000-000000000004'; BEGIN
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.education_lms_admin_published(NULL)) x WHERE x->>'id'=c::text AND NOT x?'lessons') THEN RAISE EXCEPTION 'Published course metadata missing'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.education_lms_admin_published(c)) x WHERE (x->>'id')::uuid<=c) THEN RAISE EXCEPTION 'Cursor violated'; END IF;
 IF public.education_lms_admin_enrollment(c,s)->>'state'<>'not_enrolled' THEN RAISE EXCEPTION 'Unexpected enrollment'; END IF;
 PERFORM public.education_lms_enroll(c,s,true);
 IF public.education_lms_admin_enrollment(c,s)->>'state'<>'active' THEN RAISE EXCEPTION 'Active enrollment not visible'; END IF;
END $$;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';
SELECT public.education_lms_complete(current_setting('lms.admin.course')::uuid,1);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_admin_published(NULL)$q$);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_admin_enrollment(current_setting('lms.admin.course')::uuid,'00000000-0000-4000-8000-000000000004')$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
DO $$ DECLARE c uuid:=current_setting('lms.admin.course')::uuid; s uuid:='00000000-0000-4000-8000-000000000004'; BEGIN
 PERFORM public.education_lms_enroll(c,s,false);
 IF public.education_lms_admin_enrollment(c,s)->>'state'<>'revoked' OR public.education_lms_admin_enrollment(c,s)->>'completed_count'<>'1' THEN RAISE EXCEPTION 'Revoked progress mismatch'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_function_privilege('anon','public.education_lms_admin_published(uuid)','EXECUTE') OR has_function_privilege('anon','public.education_lms_admin_enrollment(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous admin access'; END IF;
END $$;
ROLLBACK;
\echo PASS: LMS administrator-only cursor and exact enrollment lookup
