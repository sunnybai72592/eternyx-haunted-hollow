-- Disposable PostgreSQL only. Uses existing synthetic instructor/admin grants.
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
SELECT set_config('lms.ci.course',public.education_lms_create('Synthetic course','CI only','[{"title":"Lesson one","body":"Read the first lesson.","minutes":10},{"title":"Lesson two","body":"Review the second lesson.","minutes":20}]'::jsonb)::text,true);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.education_lms_owned()) c WHERE c->>'id'=current_setting('lms.ci.course')) THEN RAISE EXCEPTION 'Owner missing'; END IF;
 IF NOT public.education_lms_request(current_setting('lms.ci.course')::uuid) THEN RAISE EXCEPTION 'Request failed'; END IF;
END $$;
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_review(current_setting('lms.ci.course')::uuid,true)$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_open(current_setting('lms.ci.course')::uuid)$q$);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_create('Bad course','','[]'::jsonb)$q$);
SELECT public.education_ci_expect_denied($q$SELECT * FROM public.education_lms_progress$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.education_lms_review_queue()) c WHERE c->>'id'=current_setting('lms.ci.course')) THEN RAISE EXCEPTION 'Missing review'; END IF;
 IF jsonb_array_length(public.education_lms_review_content(current_setting('lms.ci.course')::uuid)->'lessons')<>2 THEN RAISE EXCEPTION 'Missing lesson content'; END IF;
 IF NOT public.education_lms_review(current_setting('lms.ci.course')::uuid,true) THEN RAISE EXCEPTION 'Publish failed'; END IF;
 IF NOT public.education_lms_enroll(current_setting('lms.ci.course')::uuid,'00000000-0000-4000-8000-000000000004',true) THEN RAISE EXCEPTION 'Enroll failed'; END IF;
END $$;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';
DO $$ DECLARE id uuid:=current_setting('lms.ci.course')::uuid; BEGIN
 IF jsonb_array_length(public.education_lms_open(id)->'lessons')<>2 THEN RAISE EXCEPTION 'Content inaccessible'; END IF;
 IF NOT public.education_lms_complete(id,1) OR NOT public.education_lms_complete(id,1) THEN RAISE EXCEPTION 'Complete failed'; END IF;
 IF public.education_lms_open(id)->'completed' <> '[1]'::jsonb THEN RAISE EXCEPTION 'Duplicate completion'; END IF;
 BEGIN PERFORM public.education_lms_complete(id,3); RAISE EXCEPTION 'Invalid lesson accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000005';
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_open(current_setting('lms.ci.course')::uuid)$q$);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_complete(current_setting('lms.ci.course')::uuid,2)$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
SELECT public.education_lms_enroll(current_setting('lms.ci.course')::uuid,'00000000-0000-4000-8000-000000000004',false);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_open(current_setting('lms.ci.course')::uuid)$q$);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_complete(current_setting('lms.ci.course')::uuid,2)$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
SELECT public.education_lms_enroll(current_setting('lms.ci.course')::uuid,'00000000-0000-4000-8000-000000000004',true);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';
DO $$ BEGIN IF public.education_lms_open(current_setting('lms.ci.course')::uuid)->'completed'<>'[1]'::jsonb THEN RAISE EXCEPTION 'Lost completion'; END IF; END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_class WHERE oid IN ('public.education_lms_courses'::regclass,'public.education_lms_enrollments'::regclass,'public.education_lms_progress'::regclass) AND NOT relrowsecurity)
 OR has_function_privilege('anon','public.education_lms_open(uuid)','EXECUTE')
 OR has_table_privilege('authenticated','public.education_lms_progress','INSERT')
 THEN RAISE EXCEPTION 'LMS grants unsafe'; END IF;
END $$;
ROLLBACK;
\echo PASS: LMS owner, review, enrollment, progress, revocation, reenrollment and direct-access gates
