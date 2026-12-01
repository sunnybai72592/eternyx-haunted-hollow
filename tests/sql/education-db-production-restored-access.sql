-- Disposable restored database only. No new users or data changes.
BEGIN READ ONLY;
SELECT set_config('eternyx.restore_attempt',(SELECT a.id::text FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id WHERE t.title='ETERNYX CI End-to-End Corrosion Exam' AND a.user_id='00000000-0000-4000-8000-000000000030'),true);
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000030';
DO $$ DECLARE r jsonb; BEGIN
 r:=public.education_student_verified_result(current_setting('eternyx.restore_attempt')::uuid);
 IF r->>'grade_status' IS DISTINCT FROM 'finalized' OR r->>'score' IS DISTINCT FROM '6' OR r->>'max_score' IS DISTINCT FROM '10' THEN RAISE EXCEPTION 'Restored official result mismatch'; END IF;
 IF public.education_lms_entitlement() IS DISTINCT FROM 'not_entitled' THEN RAISE EXCEPTION 'Restored entitlement activated'; END IF;
END $$;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000031';
SELECT public.education_ci_expect_denied($q$SELECT public.education_student_verified_result(current_setting('eternyx.restore_attempt')::uuid)$q$);
SELECT public.education_ci_expect_denied($q$SELECT is_correct FROM public.options LIMIT 1$q$);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_catalog()$q$);
ROLLBACK;
\echo PASS: restored verified grade, cross-account denial, answer-key secrecy and dormant LMS policy
