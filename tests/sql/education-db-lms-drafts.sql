-- Disposable only; rollback all LMS test fixtures.
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
SELECT set_config('lms.edit.course',public.education_lms_create('Original draft','CI only','[{"title":"One","body":"Original","minutes":5}]'::jsonb)::text,true);
DO $$ DECLARE c uuid:=current_setting('lms.edit.course')::uuid; BEGIN
 IF public.education_lms_load_draft(c)->>'revision'<>'1' THEN RAISE EXCEPTION 'Initial revision missing'; END IF;
 IF public.education_lms_save_draft(c,1,'Edited draft','CI only','[{"title":"One","body":"Revised","minutes":8}]'::jsonb)<>2 THEN RAISE EXCEPTION 'Save revision missing'; END IF;
 BEGIN PERFORM public.education_lms_save_draft(c,1,'Stale draft','','[{"title":"One","body":"Stale","minutes":5}]'::jsonb); RAISE EXCEPTION 'Stale overwrite accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN PERFORM public.education_lms_request_revision(c,1); RAISE EXCEPTION 'Stale review accepted'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 BEGIN PERFORM public.education_lms_save_draft(c,2,'Invalid draft','','[{"title":"One","body":"Revised","minutes":0}]'::jsonb); RAISE EXCEPTION 'Invalid content accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF public.education_lms_load_draft(c)->>'title'<>'Edited draft' OR public.education_lms_load_draft(c)->>'revision'<>'2' THEN RAISE EXCEPTION 'Failed write corrupted draft'; END IF;
END $$;
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_request(current_setting('lms.edit.course')::uuid)$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000003';
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_load_draft(current_setting('lms.edit.course')::uuid)$q$);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_save_draft(current_setting('lms.edit.course')::uuid,2,'Foreign draft','','[]'::jsonb)$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
SELECT public.education_lms_request_revision(current_setting('lms.edit.course')::uuid,2);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_save_draft(current_setting('lms.edit.course')::uuid,2,'Pending draft','','[]'::jsonb)$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
DO $$ BEGIN IF public.education_lms_review_content(current_setting('lms.edit.course')::uuid)->>'title'<>'Edited draft' THEN RAISE EXCEPTION 'Review mismatch'; END IF; END $$;
SELECT public.education_lms_review(current_setting('lms.edit.course')::uuid,false);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
DO $$ BEGIN IF public.education_lms_load_draft(current_setting('lms.edit.course')::uuid)->>'state'<>'rejected' THEN RAISE EXCEPTION 'Rejected recovery missing'; END IF; END $$;
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_save_draft(current_setting('lms.edit.course')::uuid,2,'Rejected draft','','[]'::jsonb)$q$);
SELECT set_config('lms.edit.published',public.education_lms_create('Publish test','','[{"title":"One","body":"Read","minutes":5}]'::jsonb)::text,true);
SELECT public.education_lms_request_revision(current_setting('lms.edit.published')::uuid,1);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
SELECT public.education_lms_review(current_setting('lms.edit.published')::uuid,true);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_save_draft(current_setting('lms.edit.published')::uuid,1,'Published edit','','[]'::jsonb)$q$);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_load_draft(current_setting('lms.edit.published')::uuid)$q$);
RESET ROLE;
DO $$ BEGIN IF has_function_privilege('anon','public.education_lms_load_draft(uuid)','EXECUTE') OR has_function_privilege('authenticated','public.education_lms_validate_content(text,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected private RPC grant'; END IF; END $$;
ROLLBACK;
\echo PASS: LMS draft recovery, revision conflicts, validation, ownership and published immutability
