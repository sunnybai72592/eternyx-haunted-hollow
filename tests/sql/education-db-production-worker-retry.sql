-- After the two-session lock rehearsal. All remaining mutations rolled back.
BEGIN;
SET LOCAL ROLE service_role;
DO $$ DECLARE r jsonb; BEGIN
 r:=public.education_worker_grade_batch(1);
 IF r IS DISTINCT FROM '{"processed":1,"graded":0,"pending":0,"failed":1,"quarantined":0}'::jsonb THEN RAISE EXCEPTION 'Malformed record not deferred'; END IF;
 r:=public.education_worker_grade_batch(1);
 IF r IS DISTINCT FROM '{"processed":1,"graded":1,"pending":0,"failed":0,"quarantined":0}'::jsonb THEN RAISE EXCEPTION 'Cooling record starved healthy candidate'; END IF;
 IF public.education_worker_grade_batch(20)->>'processed'<>'0' THEN RAISE EXCEPTION 'Cooldown or finalized replay failed'; END IF;
END $$;
RESET ROLE;
DO $$ DECLARE n integer; r jsonb; BEGIN
 FOR n IN 1..5 LOOP
  IF NOT EXISTS(SELECT 1 FROM public.education_worker_grade_retry WHERE attempt_id='70000000-0000-4000-8000-000000000034' AND failure_count=n AND quarantined=(n=5)
   AND (CASE WHEN n=5 THEN retry_after IS NULL ELSE retry_after>clock_timestamp() AND retry_after<=clock_timestamp()+interval '1 minute'*(1 << (n-1)) END)) THEN RAISE EXCEPTION 'Retry state mismatch'; END IF;
  IF n<5 THEN
   -- CI-only clock simulation, never an application recovery mechanism.
   UPDATE public.education_worker_grade_retry SET retry_after=clock_timestamp()-interval '1 second' WHERE attempt_id='70000000-0000-4000-8000-000000000034';
   r:=public.education_worker_grade_batch(1);
   IF (r->>'failed') IS DISTINCT FROM '1' OR (r->>'quarantined') IS DISTINCT FROM (CASE WHEN n=4 THEN '1' ELSE '0' END) THEN RAISE EXCEPTION 'Retry/quarantine mismatch'; END IF;
  END IF;
 END LOOP;
 IF public.education_worker_grade_batch(20)->>'processed'<>'0' THEN RAISE EXCEPTION 'Quarantined record replayed'; END IF;
 IF EXISTS(SELECT 1 FROM public.education_final_grades WHERE attempt_id='70000000-0000-4000-8000-000000000034')
 OR EXISTS(SELECT 1 FROM public.user_attempts WHERE id='70000000-0000-4000-8000-000000000034' AND (score IS NOT NULL OR max_score IS NOT NULL))
 OR EXISTS(SELECT 1 FROM public.user_answers WHERE attempt_id='70000000-0000-4000-8000-000000000034' AND (points_awarded IS NOT NULL OR is_correct IS NOT NULL))
 OR (SELECT count(*) FROM public.education_final_grades WHERE attempt_id IN ('70000000-0000-4000-8000-000000000035','70000000-0000-4000-8000-000000000036') AND score=0 AND max_score=10)<>2 THEN RAISE EXCEPTION 'Grade preservation failed'; END IF;
 IF has_function_privilege('anon','public.education_worker_grade_batch(integer)','EXECUTE') OR has_function_privilege('authenticated','public.education_worker_grade_batch(integer)','EXECUTE')
 OR has_table_privilege('service_role','public.education_worker_grade_retry','SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'Unexpected retry access'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT public.education_ci_expect_denied($q$SELECT public.education_worker_grade_batch(1)$q$);
SELECT public.education_ci_expect_denied($q$SELECT * FROM public.education_worker_grade_retry$q$);
RESET ROLE;
ROLLBACK;
\echo PASS: five bounded failures, exponential backoff, quarantine, healthy grade recovery, private state and immutable records
