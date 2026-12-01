-- Disposable synthetic production-shaped DB; follows the #1008 rollback test.
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000030';
SELECT public.education_ci_expect_denied($q$SELECT public.education_admin_worker_health()$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
SELECT public.education_ci_expect_denied($q$SELECT public.education_admin_worker_health()$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
DO $$ DECLARE r jsonb; BEGIN
 r:=public.education_admin_worker_health();
 IF r IS DISTINCT FROM '{"schema":1,"expired_due":0,"ready":2,"pending_review":0,"cooling":0,"quarantined":0,"quarantined_total":0,"requeue_receipts":0,"empty_execution_gate":false}'::jsonb THEN RAISE EXCEPTION 'Unexpected initial aggregate health: %',r; END IF;
END $$;
RESET ROLE;
INSERT INTO public.education_worker_grade_retry(attempt_id,failure_count,retry_after,quarantined) VALUES
 ('70000000-0000-4000-8000-000000000034',5,NULL,true),
 ('70000000-0000-4000-8000-000000000036',1,statement_timestamp()+interval '5 minutes',false);
SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb; BEGIN
 r:=public.education_admin_worker_health();
 IF r IS DISTINCT FROM '{"schema":1,"expired_due":0,"ready":0,"pending_review":0,"cooling":1,"quarantined":1,"quarantined_total":1,"requeue_receipts":0,"empty_execution_gate":true}'::jsonb THEN RAISE EXCEPTION 'Unexpected deferred aggregate health: %',r; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_function_privilege('anon','public.education_admin_worker_health()','EXECUTE') OR has_function_privilege('service_role','public.education_admin_worker_health()','EXECUTE')
 THEN RAISE EXCEPTION 'Unintended monitor grant'; END IF;
END $$;
ROLLBACK;
\echo PASS: administrator-only aggregate health, ready/cooling/quarantine distinction and no worker activation
