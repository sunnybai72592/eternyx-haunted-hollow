-- Disposable CI only. The prior retry test rolled back its five failures.
-- Seed exact quarantine markers to exercise operator decisions independently.
BEGIN;
INSERT INTO public.education_worker_grade_retry(attempt_id,failure_count,retry_after,quarantined,updated_at)
 VALUES ('70000000-0000-4000-8000-000000000034',5,NULL,true,statement_timestamp()),
 ('70000000-0000-4000-8000-000000000036',5,NULL,true,statement_timestamp());
SELECT set_config('worker.recovery.bad_version',(SELECT updated_at::text FROM public.education_worker_grade_retry WHERE attempt_id='70000000-0000-4000-8000-000000000034'),true);
SELECT set_config('worker.recovery.good_version',(SELECT updated_at::text FROM public.education_worker_grade_retry WHERE attempt_id='70000000-0000-4000-8000-000000000036'),true);
CREATE TEMP TABLE recovery_baseline AS SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) AS attempts FROM public.user_attempts a;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
SELECT public.education_ci_expect_denied($q$SELECT public.education_admin_worker_quarantine(20)$q$);
SELECT public.education_ci_expect_denied($q$SELECT public.education_admin_worker_requeue('70000000-0000-4000-8000-000000000034',current_setting('worker.recovery.bad_version')::timestamptz,'source_reconciled')$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
DO $$ DECLARE items jsonb; r jsonb; BEGIN
 items:=public.education_admin_worker_quarantine(20);
 IF jsonb_array_length(items)<>2 OR EXISTS(SELECT 1 FROM jsonb_array_elements(items) i WHERE (SELECT count(*) FROM jsonb_object_keys(i))<>3 OR i->>'requeue_available' IS DISTINCT FROM 'true') THEN RAISE EXCEPTION 'Queue contract mismatch'; END IF;
 BEGIN PERFORM public.education_admin_worker_requeue('70000000-0000-4000-8000-000000000034',current_setting('worker.recovery.bad_version')::timestamptz-interval '1 second','source_reconciled'); RAISE EXCEPTION 'Stale quarantine accepted'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
 BEGIN PERFORM public.education_admin_worker_requeue('70000000-0000-4000-8000-000000000035',current_setting('worker.recovery.bad_version')::timestamptz,'source_reconciled'); RAISE EXCEPTION 'Finalized attempt accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=public.education_admin_worker_requeue('70000000-0000-4000-8000-000000000034',current_setting('worker.recovery.bad_version')::timestamptz,'transient_failure_reviewed');
 IF r IS DISTINCT FROM '{"status":"requeued","attempt_id":"70000000-0000-4000-8000-000000000034","remaining_failure_budget":1}'::jsonb THEN RAISE EXCEPTION 'Recovery receipt mismatch'; END IF;
 r:=public.education_admin_worker_requeue('70000000-0000-4000-8000-000000000036',current_setting('worker.recovery.good_version')::timestamptz,'source_reconciled');
 IF r->>'status' IS DISTINCT FROM 'requeued' THEN RAISE EXCEPTION 'Healthy recovery denied'; END IF;
 BEGIN PERFORM public.education_admin_worker_requeue('70000000-0000-4000-8000-000000000034',current_setting('worker.recovery.bad_version')::timestamptz,'source_reconciled'); RAISE EXCEPTION 'Duplicate recovery accepted'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
END $$;
SELECT public.education_ci_expect_denied($q$SELECT * FROM public.education_worker_requeue_receipts$q$);
RESET ROLE;
DO $$ BEGIN
 IF (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id) FROM public.user_attempts a) IS DISTINCT FROM (SELECT attempts FROM recovery_baseline)
 OR (SELECT count(*) FROM public.education_worker_requeue_receipts WHERE operator_id='00000000-0000-4000-8000-000000000001')<>2
 OR (SELECT count(*) FROM public.education_worker_grade_retry WHERE failure_count=4 AND NOT quarantined)<>2 THEN RAISE EXCEPTION 'Requeue altered attempts or receipt mismatch'; END IF;
END $$;
SET LOCAL ROLE service_role;
DO $$ DECLARE r jsonb; BEGIN
 r:=public.education_worker_grade_batch(2);
 IF r IS DISTINCT FROM '{"processed":2,"graded":1,"pending":0,"failed":1,"quarantined":1}'::jsonb THEN RAISE EXCEPTION 'One-shot recovery outcomes mismatch'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.education_final_grades WHERE attempt_id='70000000-0000-4000-8000-000000000036' AND score=0 AND max_score=10)<>1
 OR EXISTS(SELECT 1 FROM public.education_final_grades WHERE attempt_id='70000000-0000-4000-8000-000000000034')
 OR (SELECT count(*) FROM public.education_worker_requeue_receipts)<>2
 OR has_function_privilege('anon','public.education_admin_worker_requeue(uuid,timestamptz,text)','EXECUTE')
 OR has_table_privilege('service_role','public.education_worker_requeue_receipts','SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'Recovery boundary failed'; END IF;
 PERFORM set_config('worker.recovery.new_version',(SELECT updated_at::text FROM public.education_worker_grade_retry WHERE attempt_id='70000000-0000-4000-8000-000000000034'),true);
END $$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
DO $$ BEGIN
 IF public.education_admin_worker_quarantine(20)->0->>'requeue_available' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Spent recovery not indicated'; END IF;
 BEGIN PERFORM public.education_admin_worker_requeue('70000000-0000-4000-8000-000000000034',current_setting('worker.recovery.new_version')::timestamptz,'source_reconciled'); RAISE EXCEPTION 'Second recovery accepted'; EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo PASS: administrator-only exact-version recovery, one-shot budget, receipts, preserved records, healthy recovery and permanent quarantine after failed retry
