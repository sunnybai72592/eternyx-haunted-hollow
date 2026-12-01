-- Synthetic production-shaped database, only after the existing 17-step CBT journey.
BEGIN;
INSERT INTO auth.users(id) VALUES ('00000000-0000-4000-8000-000000000032'),('00000000-0000-4000-8000-000000000033');
SELECT set_config('worker.test',(SELECT id::text FROM public.tests WHERE title='ETERNYX CI End-to-End Corrosion Exam'),true);
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
SELECT public.education_admin_enroll_student(current_setting('worker.test')::uuid,'00000000-0000-4000-8000-000000000031');
SELECT public.education_admin_enroll_student(current_setting('worker.test')::uuid,'00000000-0000-4000-8000-000000000032');
SELECT public.education_admin_enroll_student(current_setting('worker.test')::uuid,'00000000-0000-4000-8000-000000000033');
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000031';
SELECT set_config('worker.expired',(public.start_cbt_attempt(current_setting('worker.test')::uuid)->>'id'),true);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000032';
SELECT set_config('worker.fresh',(public.start_cbt_attempt(current_setting('worker.test')::uuid)->>'id'),true);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000033';
SELECT set_config('worker.pending',(public.start_cbt_attempt(current_setting('worker.test')::uuid)->>'id'),true);
SELECT public.save_cbt_answer(current_setting('worker.pending')::uuid,(SELECT id FROM public.questions WHERE test_id=current_setting('worker.test')::uuid AND question_type='short_answer'),NULL,'Synthetic written response');
SELECT public.submit_cbt_attempt(current_setting('worker.pending')::uuid);
SELECT public.education_ci_expect_denied($q$SELECT public.education_worker_expire(1)$q$);
SELECT public.education_ci_expect_denied($q$SELECT public.education_worker_grade_candidates(1)$q$);
RESET ROLE;
UPDATE public.user_attempts SET start_time=clock_timestamp()-interval '2 hours' WHERE id=current_setting('worker.expired')::uuid;
SET LOCAL ROLE service_role;
DO $$ DECLARE ids jsonb; BEGIN
 IF public.education_worker_expire(1)<>1 OR public.education_worker_expire(1)<>0 THEN RAISE EXCEPTION 'Expiration not idempotent'; END IF;
 ids:=public.education_worker_grade_candidates(10);
 IF ids IS DISTINCT FROM jsonb_build_array(current_setting('worker.expired')) THEN RAISE EXCEPTION 'Unexpected candidate or pending-review starvation'; END IF;
 IF public.education_finalize_cbt_grade(current_setting('worker.expired')::uuid)->>'status' IS DISTINCT FROM 'finalized' THEN RAISE EXCEPTION 'Worker finalizer failed'; END IF;
 IF public.education_worker_grade_candidates(10)<>'[]'::jsonb THEN RAISE EXCEPTION 'Finalized candidate replay'; END IF;
 BEGIN PERFORM public.education_worker_expire(21); RAISE EXCEPTION 'Invalid batch accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT status FROM public.user_attempts WHERE id=current_setting('worker.fresh')::uuid)<>'in_progress'
 OR (SELECT status FROM public.user_attempts WHERE id=current_setting('worker.expired')::uuid)<>'auto_submitted'
 OR EXISTS(SELECT 1 FROM public.education_final_grades WHERE attempt_id=current_setting('worker.pending')::uuid)
 OR (SELECT count(*) FROM public.education_final_grades WHERE attempt_id=current_setting('worker.expired')::uuid AND score=0 AND max_score=10)<>1 THEN RAISE EXCEPTION 'Worker altered fresh/pending records or wrong grade'; END IF;
 IF has_function_privilege('anon','public.education_worker_expire(integer)','EXECUTE') OR has_function_privilege('anon','public.education_worker_grade_candidates(integer)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous worker grant'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
SELECT public.education_instructor_review_written_answer((SELECT (x->>'answer_id')::uuid FROM jsonb_array_elements(public.education_instructor_written_review_queue()) x WHERE x->>'attempt_id'=current_setting('worker.pending')),1);
SET LOCAL ROLE service_role;
DO $$ BEGIN
 IF public.education_worker_grade_candidates(10) IS DISTINCT FROM jsonb_build_array(current_setting('worker.pending')) THEN RAISE EXCEPTION 'Reviewed exam not recovered'; END IF;
 IF public.education_finalize_cbt_grade(current_setting('worker.pending')::uuid)->>'status'<>'finalized' THEN RAISE EXCEPTION 'Reviewed exam not finalized'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
\echo PASS: deadline, fresh isolation, pending-review exclusion, reviewed recovery, immutable finalizer, service-only access
