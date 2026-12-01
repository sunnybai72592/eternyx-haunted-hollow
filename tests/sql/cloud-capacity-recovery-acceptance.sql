-- Disposable PG17 only, following Phase 8–10 and concurrency acceptance.
DO $backfill$
BEGIN
 IF (SELECT count(*) FROM public.cloud_capacity_recovery)<>(SELECT count(*) FROM public.cloud_capacity_holds) OR NOT EXISTS(SELECT 1 FROM public.cloud_capacity_recovery) THEN RAISE EXCEPTION 'Recovery backfill incomplete'; END IF;
 IF EXISTS(SELECT 1 FROM public.cloud_capacity_holds h LEFT JOIN public.cloud_capacity_recovery j USING(owner_id,request_id) WHERE j.request_id IS NULL OR j.plan_instance_id<>h.plan_instance_id OR j.released_at IS DISTINCT FROM h.released_at) THEN RAISE EXCEPTION 'Backfill mismatch'; END IF;
END $backfill$;
SET ROLE authenticated;
SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
SET request.jwt.claim.is_anonymous='false';
DELETE FROM public.cloud_resource_plans;
INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes)
 SELECT n,'kubernetes','staging','namespace',1,256,1,15 FROM generate_series(1,3) n;
RESET ROLE;
SET ROLE service_role;
DO $lifecycle$
DECLARE a uuid:='11111111-1111-4111-8111-111111111111'; b uuid:='22222222-2222-4222-8222-222222222222';
 p1 uuid; p2 uuid; p3 uuid; r1 uuid:=gen_random_uuid(); r2 uuid:=gen_random_uuid(); r3 uuid:=gen_random_uuid(); j jsonb;
BEGIN
 SELECT plan_instance_id INTO STRICT p1 FROM public.cloud_resource_plans WHERE owner_id=a AND slot=1;
 SELECT plan_instance_id INTO STRICT p2 FROM public.cloud_resource_plans WHERE owner_id=a AND slot=2;
 SELECT plan_instance_id INTO STRICT p3 FROM public.cloud_resource_plans WHERE owner_id=a AND slot=3;
 j:=public.cloud_rehearse_capacity_hold(a,1::smallint,p1,r1);
 IF j->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'First hold denied'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,1::smallint,p1,r1);
 IF j->>'reused' IS DISTINCT FROM 'true' OR (SELECT count(*) FROM public.cloud_capacity_recovery WHERE owner_id=a AND request_id=r1)<>1 THEN RAISE EXCEPTION 'Retry journal duplicate'; END IF;
 j:=public.cloud_claim_recovery_rehearsal(a,r1,p1);
 IF j->>'fence' IS DISTINCT FROM '1' OR j->>'execution_authorized' IS DISTINCT FROM 'false' OR j->>'actual_capacity_reserved' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'First lease unsafe'; END IF;
 j:=public.cloud_claim_recovery_rehearsal(a,r1,p1);
 IF j->>'reason' IS DISTINCT FROM 'lease_busy' THEN RAISE EXCEPTION 'Concurrent lease admitted'; END IF;
 j:=public.cloud_claim_recovery_rehearsal(b,r1,p1);
 IF j->>'reason' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'Foreign lease admitted'; END IF;
 j:=public.cloud_finish_recovery_rehearsal(b,r1,p1,1,'verified');
 IF j->>'reason' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'Foreign result admitted'; END IF;
 -- Simulate a crashed lease, not external work or a system clock change.
 UPDATE public.cloud_capacity_recovery SET lease_until=clock_timestamp()-interval '1 second' WHERE owner_id=a AND request_id=r1;
 j:=public.cloud_finish_recovery_rehearsal(a,r1,p1,1,'verified');
 IF j->>'reason' IS DISTINCT FROM 'lease_expired' THEN RAISE EXCEPTION 'Expired result admitted'; END IF;
 j:=public.cloud_claim_recovery_rehearsal(a,r1,p1);
 IF j->>'fence' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'Takeover fence missing'; END IF;
 j:=public.cloud_finish_recovery_rehearsal(a,r1,p1,1,'verified');
 IF j->>'reason' IS DISTINCT FROM 'stale_fence' THEN RAISE EXCEPTION 'Stale worker result admitted'; END IF;
 j:=public.cloud_finish_recovery_rehearsal(a,r1,p1,2,'verified');
 IF j->>'result' IS DISTINCT FROM 'verified' OR j->>'reused' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Current result denied'; END IF;
 j:=public.cloud_finish_recovery_rehearsal(a,r1,p1,2,'verified');
 IF j->>'reused' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Final retry unsafe'; END IF;
 j:=public.cloud_finish_recovery_rehearsal(a,r1,p1,2,'needs_review');
 IF j->>'reason' IS DISTINCT FROM 'finalized' THEN RAISE EXCEPTION 'Final result rewritten'; END IF;
 j:=public.cloud_claim_recovery_rehearsal(a,r1,p1);
 IF j->>'reason' IS DISTINCT FROM 'finalized' THEN RAISE EXCEPTION 'Final lease reopened'; END IF;
 j:=public.cloud_release_capacity_hold(a,p1,r1);
 IF j->>'state' IS DISTINCT FROM 'released' OR NOT EXISTS(SELECT 1 FROM public.cloud_capacity_recovery WHERE owner_id=a AND request_id=r1 AND released_at IS NOT NULL AND result='verified') THEN RAISE EXCEPTION 'Release evidence not retained'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,2::smallint,p2,r2);
 IF j->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'Second hold denied'; END IF;
 FOR i IN 1..3 LOOP
  j:=public.cloud_claim_recovery_rehearsal(a,r2,p2);
  IF j->>'fence' IS DISTINCT FROM i::text THEN RAISE EXCEPTION 'Fence sequence invalid'; END IF;
  UPDATE public.cloud_capacity_recovery SET lease_until=clock_timestamp()-interval '1 second' WHERE owner_id=a AND request_id=r2;
 END LOOP;
 j:=public.cloud_claim_recovery_rehearsal(a,r2,p2);
 IF j->>'reason' IS DISTINCT FROM 'attempt_limit' THEN RAISE EXCEPTION 'Unbounded retries'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,3::smallint,p3,r3);
 IF j->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'Third hold denied'; END IF;
 j:=public.cloud_claim_recovery_rehearsal(a,r3,p3);
 IF j->>'fence' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Third claim denied'; END IF;
 j:=public.cloud_release_capacity_hold(a,p3,r3);
 IF j->>'state' IS DISTINCT FROM 'released' THEN RAISE EXCEPTION 'Third release denied'; END IF;
 j:=public.cloud_finish_recovery_rehearsal(a,r3,p3,1,'verified');
 IF j->>'reason' IS DISTINCT FROM 'hold_inactive' THEN RAISE EXCEPTION 'Released work accepted'; END IF;
 PERFORM set_config('cloud.test.recovery_request',r1::text,false);
 PERFORM set_config('cloud.test.recovery_instance',p1::text,false);
 PERFORM set_config('cloud.test.interrupted_request',r2::text,false);
 PERFORM set_config('cloud.test.interrupted_instance',p2::text,false);
END $lifecycle$;
RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
DELETE FROM public.cloud_resource_plans WHERE slot IN(1,2);
INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes) VALUES(1,'kubernetes','staging','namespace',1,256,1,15);
DO $rls$
BEGIN
 IF EXISTS(SELECT 1 FROM public.cloud_capacity_recovery WHERE owner_id<>'11111111-1111-4111-8111-111111111111') OR NOT EXISTS(SELECT 1 FROM public.cloud_capacity_recovery WHERE request_id=current_setting('cloud.test.recovery_request')::uuid AND result='verified' AND released_at IS NOT NULL) THEN RAISE EXCEPTION 'Owner recovery evidence lost or leaked'; END IF;
 IF has_function_privilege('authenticated','public.cloud_claim_recovery_rehearsal(uuid,uuid,uuid)','EXECUTE') OR has_function_privilege('authenticated','public.cloud_finish_recovery_rehearsal(uuid,uuid,uuid,integer,text)','EXECUTE') OR has_table_privilege('authenticated','public.cloud_capacity_recovery','INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'Unsafe client grants'; END IF;
END $rls$;
SET request.jwt.claim.is_anonymous='true';
DO $anonymous$
BEGIN
 IF EXISTS(SELECT 1 FROM public.cloud_capacity_recovery) THEN RAISE EXCEPTION 'Anonymous session saw recovery'; END IF;
END $anonymous$;
SET request.jwt.claim.is_anonymous='false';
RESET ROLE;
SET ROLE service_role;
DO $retired$
DECLARE a uuid:='11111111-1111-4111-8111-111111111111'; old_p uuid:=current_setting('cloud.test.recovery_instance')::uuid; old_r uuid:=current_setting('cloud.test.recovery_request')::uuid; new_p uuid; j jsonb;
BEGIN
 SELECT plan_instance_id INTO STRICT new_p FROM public.cloud_resource_plans WHERE owner_id=a AND slot=1;
 j:=public.cloud_rehearse_capacity_hold(a,1::smallint,old_p,old_r);
 IF j->>'reason' IS DISTINCT FROM 'plan_retired' THEN RAISE EXCEPTION 'Retired request resurrected'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,1::smallint,new_p,old_r);
 IF j->>'reason' IS DISTINCT FROM 'idempotency_conflict' THEN RAISE EXCEPTION 'Old request rebound'; END IF;
 j:=public.cloud_release_capacity_hold(a,old_p,old_r);
 IF j->>'reason' IS DISTINCT FROM 'plan_retired' THEN RAISE EXCEPTION 'Retired release unclear'; END IF;
 j:=public.cloud_finish_recovery_rehearsal(a,old_r,old_p,2,'verified');
 IF j->>'reused' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Durable final receipt missing'; END IF;
 j:=public.cloud_finish_recovery_rehearsal(a,current_setting('cloud.test.interrupted_request')::uuid,current_setting('cloud.test.interrupted_instance')::uuid,3,'verified');
 IF j->>'reason' IS DISTINCT FROM 'plan_retired' THEN RAISE EXCEPTION 'Deleted plan result accepted'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,1::smallint,new_p,gen_random_uuid());
 IF j->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'Replacement cannot use new request'; END IF;
 -- Fill ONLY the isolated CI recovery ledger to test the fail-closed bound.
 INSERT INTO public.cloud_capacity_recovery(owner_id,request_id,slot,plan_instance_id,held_at,expires_at)
 SELECT a,gen_random_uuid(),1,gen_random_uuid(),now()-interval '1 hour',now()-interval '30 minutes'
 FROM generate_series(1,64-(SELECT count(*)::integer FROM public.cloud_capacity_recovery WHERE owner_id=a));
END $retired$;
RESET ROLE;
SET ROLE authenticated;
INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes) VALUES(2,'kubernetes','staging','namespace',1,256,1,15);
RESET ROLE;
SET ROLE service_role;
DO $cap$
DECLARE a uuid:='11111111-1111-4111-8111-111111111111'; p uuid; j jsonb;
BEGIN
 SELECT plan_instance_id INTO STRICT p FROM public.cloud_resource_plans WHERE owner_id=a AND slot=2;
 j:=public.cloud_rehearse_capacity_hold(a,2::smallint,p,gen_random_uuid());
 IF j->>'reason' IS DISTINCT FROM 'recovery_history_limit' OR EXISTS(SELECT 1 FROM public.cloud_capacity_holds WHERE owner_id=a AND slot=2) THEN RAISE EXCEPTION 'History cap failed'; END IF;
END $cap$;
RESET ROLE;
