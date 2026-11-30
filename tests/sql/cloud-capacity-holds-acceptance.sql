-- Phase 9 test leaves A slot 4 (Kubernetes) and B slot 1 (AWS).
SET ROLE authenticated;
SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
SET request.jwt.claim.is_anonymous='false';
INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes)
 SELECT n,'kubernetes','staging','namespace',2,2048,10,60 FROM generate_series(1,3) n;
RESET ROLE;
SET ROLE service_role;
DO $holds$
DECLARE a uuid:='11111111-1111-4111-8111-111111111111';
 b uuid:='22222222-2222-4222-8222-222222222222';
 p1 uuid; p2 uuid; p3 uuid; pb uuid;
 k1 uuid:=gen_random_uuid(); k2 uuid:=gen_random_uuid(); k3 uuid:=gen_random_uuid(); kb uuid:=gen_random_uuid();
 j jsonb;
BEGIN
 SELECT plan_instance_id INTO STRICT p1 FROM public.cloud_resource_plans WHERE owner_id=a AND slot=1;
 SELECT plan_instance_id INTO STRICT p2 FROM public.cloud_resource_plans WHERE owner_id=a AND slot=2;
 SELECT plan_instance_id INTO STRICT p3 FROM public.cloud_resource_plans WHERE owner_id=a AND slot=3;
 SELECT plan_instance_id INTO STRICT pb FROM public.cloud_resource_plans WHERE owner_id=b AND slot=1;
 j:=public.cloud_rehearse_capacity_hold(a,1::smallint,p1,k1);
 IF j->>'state' IS DISTINCT FROM 'held' OR j->>'actual_capacity_reserved' IS DISTINCT FROM 'false' OR j->>'execution_authorized' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'First hold denied or unsafe'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,1::smallint,p1,k1);
 IF j->>'reused' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Retry not idempotent'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,2::smallint,p2,k1);
 IF j->>'reason' IS DISTINCT FROM 'idempotency_conflict' THEN RAISE EXCEPTION 'Changed request accepted'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,1::smallint,p1,gen_random_uuid());
 IF j->>'reason' IS DISTINCT FROM 'plan_already_consumed' THEN RAISE EXCEPTION 'Duplicate slot hold'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,2::smallint,p2,k2);
 IF j->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'Second hold denied'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,3::smallint,p3,k3);
 IF j->>'reason' IS DISTINCT FROM 'rehearsal_quota' THEN RAISE EXCEPTION 'Third hold allowed'; END IF;
 j:=public.cloud_rehearse_capacity_hold(b,1::smallint,p1,kb);
 IF j->>'reason' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'Foreign instance admitted'; END IF;
 j:=public.cloud_rehearse_capacity_hold(b,1::smallint,pb,kb);
 IF j->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'B quota not independent'; END IF;
 j:=public.cloud_release_capacity_hold(b,p1,k1);
 IF j->>'reason' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'Foreign release'; END IF;
 j:=public.cloud_release_capacity_hold(a,p2,k1);
 IF j->>'reason' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'Stale instance release'; END IF;
 j:=public.cloud_release_capacity_hold(a,p1,k1);
 IF j->>'state' IS DISTINCT FROM 'released' OR j->>'reused' IS DISTINCT FROM 'false' THEN RAISE EXCEPTION 'Release failed'; END IF;
 j:=public.cloud_release_capacity_hold(a,p1,k1);
 IF j->>'reused' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Release not idempotent'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,1::smallint,p1,k1);
 IF j->>'state' IS DISTINCT FROM 'released' THEN RAISE EXCEPTION 'Released hold resurrected'; END IF;
 j:=public.cloud_rehearse_capacity_hold(a,3::smallint,p3,k3);
 IF j->>'state' IS DISTINCT FROM 'held' THEN RAISE EXCEPTION 'Released quota not returned'; END IF;
 -- Synthetic expiry only, inside disposable CI.
 UPDATE public.cloud_capacity_holds SET held_at=clock_timestamp()-interval '61 minutes',expires_at=clock_timestamp()-interval '2 minutes' WHERE owner_id=a AND slot=2;
 j:=public.cloud_rehearse_capacity_hold(a,2::smallint,p2,k2);
 IF j->>'state' IS DISTINCT FROM 'expired' THEN RAISE EXCEPTION 'Expired hold resurrected'; END IF;
 j:=public.cloud_release_capacity_hold(a,p2,k2);
 IF j->>'state' IS DISTINCT FROM 'expired' THEN RAISE EXCEPTION 'Expiry rewritten'; END IF;
END $holds$;
RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
DO $rls$
BEGIN
 IF (SELECT count(*) FROM public.cloud_capacity_holds)<>3 OR EXISTS(SELECT 1 FROM public.cloud_capacity_holds WHERE owner_id<>'11111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Owner RLS failed'; END IF;
 IF has_function_privilege('authenticated','public.cloud_rehearse_capacity_hold(uuid,smallint,uuid,uuid)','EXECUTE') OR has_function_privilege('authenticated','public.cloud_release_capacity_hold(uuid,uuid,uuid)','EXECUTE') OR has_table_privilege('authenticated','public.cloud_capacity_holds','INSERT,UPDATE,DELETE') OR has_column_privilege('authenticated','public.cloud_resource_plans','plan_instance_id','INSERT') THEN RAISE EXCEPTION 'Client mutation privilege'; END IF;
END $rls$;
SET request.jwt.claim.is_anonymous='true';
DO $anonymous$
BEGIN
 IF EXISTS(SELECT 1 FROM public.cloud_capacity_holds) THEN RAISE EXCEPTION 'Anonymous session hold read'; END IF;
END $anonymous$;
SET request.jwt.claim.is_anonymous='false';
-- Replace a plan in the same slot. Old instance and associated hold disappear.
DO $replace$
DECLARE old_id uuid; new_id uuid;
BEGIN
 SELECT plan_instance_id INTO STRICT old_id FROM public.cloud_resource_plans WHERE slot=1;
 DELETE FROM public.cloud_resource_plans WHERE slot=1;
 INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes) VALUES(1,'kubernetes','staging','namespace',1,256,1,15);
 SELECT plan_instance_id INTO STRICT new_id FROM public.cloud_resource_plans WHERE slot=1;
 IF old_id=new_id OR EXISTS(SELECT 1 FROM public.cloud_capacity_holds WHERE slot=1) THEN RAISE EXCEPTION 'Instance replacement unsafe'; END IF;
 PERFORM set_config('cloud.test.old_plan',old_id::text,false);
END $replace$;
RESET ROLE;
SET ROLE service_role;
DO $stale$
DECLARE j jsonb;
BEGIN
 j:=public.cloud_rehearse_capacity_hold('11111111-1111-4111-8111-111111111111',1::smallint,current_setting('cloud.test.old_plan')::uuid,gen_random_uuid());
 IF j->>'reason' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'Stale plan admitted'; END IF;
END $stale$;
RESET ROLE;
SET ROLE anon;
DO $anon$
BEGIN
 IF has_function_privilege('anon','public.cloud_rehearse_capacity_hold(uuid,smallint,uuid,uuid)','EXECUTE') OR has_function_privilege('anon','public.cloud_release_capacity_hold(uuid,uuid,uuid)','EXECUTE') OR has_table_privilege('anon','public.cloud_capacity_holds','SELECT') THEN RAISE EXCEPTION 'Anonymous privilege'; END IF;
END $anon$;
RESET ROLE;
