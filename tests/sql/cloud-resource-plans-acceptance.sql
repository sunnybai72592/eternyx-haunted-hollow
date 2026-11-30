-- Run after Phase 8 acceptance, which leaves B's aws/staging intent.
SET ROLE authenticated;
SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
SET request.jwt.claim.is_anonymous='false';
INSERT INTO public.cloud_provider_connection_intents(provider,environment) VALUES('aws','staging'),('kubernetes','staging'),('cloudflare','staging');
INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes)
 SELECT n,'aws','staging','container',2,2048,10,60 FROM generate_series(1,4) n;
DO $limits$
BEGIN
 IF (SELECT count(*) FROM public.cloud_resource_plans)<>4 OR
 (SELECT sum(cpu_cores) FROM public.cloud_resource_plans)<>8 OR
 (SELECT sum(memory_mib) FROM public.cloud_resource_plans)<>8192 OR
 (SELECT sum(storage_gib) FROM public.cloud_resource_plans)<>40 OR
 (SELECT sum(duration_minutes) FROM public.cloud_resource_plans)<>240 THEN RAISE EXCEPTION 'Incorrect quota totals'; END IF;
 BEGIN
  INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes) VALUES(5,'aws','staging','container',1,256,1,15);
  RAISE EXCEPTION 'Fifth slot allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes) VALUES(1,'aws','staging','container',1,256,1,15);
  RAISE EXCEPTION 'Duplicate slot allowed';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  UPDATE public.cloud_resource_plans SET cpu_cores=1;
  RAISE EXCEPTION 'Update allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $limits$;
SET request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
DO $b$
BEGIN
 IF EXISTS(SELECT 1 FROM public.cloud_resource_plans) THEN RAISE EXCEPTION 'A plans leaked'; END IF;
 DELETE FROM public.cloud_resource_plans WHERE owner_id='11111111-1111-4111-8111-111111111111';
 IF FOUND THEN RAISE EXCEPTION 'Foreign delete'; END IF;
 BEGIN
  INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes) VALUES(1,'kubernetes','staging','namespace',1,256,1,15);
  RAISE EXCEPTION 'Foreign provider intent admitted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $b$;
INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes) VALUES(1,'aws','staging','container',1,512,2,30);
SET request.jwt.claim.is_anonymous='true';
DO $anonymous$
BEGIN
 IF EXISTS(SELECT 1 FROM public.cloud_resource_plans) THEN RAISE EXCEPTION 'Anonymous auth read'; END IF;
 BEGIN
  INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes) VALUES(2,'aws','staging','container',1,256,1,15);
  RAISE EXCEPTION 'Anonymous auth insert';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $anonymous$;
SET request.jwt.claim.is_anonymous='false';
SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
DELETE FROM public.cloud_resource_plans WHERE slot=4;
DO $bounds$
DECLARE vals integer[];
BEGIN
 FOREACH vals SLICE 1 IN ARRAY ARRAY[[3,256,1,15],[1,2050,1,15],[1,257,1,15],[1,256,11,15],[1,256,1,61],[1,256,1,16]] LOOP
  BEGIN
   INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes)
   VALUES(4,'aws','staging','container',vals[1],vals[2],vals[3],vals[4]);
   RAISE EXCEPTION 'Invalid resource bound accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
 END LOOP;
 BEGIN
  INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes)
  VALUES(4,'cloudflare','staging','container',1,256,1,15);
  RAISE EXCEPTION 'Unsupported compute model accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes)
  VALUES(4,'aws','staging','namespace',1,256,1,15);
  RAISE EXCEPTION 'Unsupported namespace accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $bounds$;
INSERT INTO public.cloud_resource_plans(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes) VALUES(4,'kubernetes','staging','namespace',1,256,1,15);
DELETE FROM public.cloud_provider_connection_intents WHERE provider='aws' AND environment='staging';
DO $cascade$
BEGIN
 IF (SELECT count(*) FROM public.cloud_resource_plans)<>1 OR NOT EXISTS(SELECT 1 FROM public.cloud_resource_plans WHERE slot=4) THEN RAISE EXCEPTION 'Wrong dependent metadata removed'; END IF;
END $cascade$;
RESET ROLE;
SET ROLE anon;
DO $anon$
BEGIN
 BEGIN
  PERFORM 1 FROM public.cloud_resource_plans;
  RAISE EXCEPTION 'Anonymous role read';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $anon$;
RESET ROLE;
DO $final$
BEGIN
 IF (SELECT count(*) FROM public.cloud_resource_plans)<>2 OR NOT EXISTS(SELECT 1 FROM public.cloud_resource_plans WHERE owner_id='22222222-2222-4222-8222-222222222222' AND slot=1) THEN RAISE EXCEPTION 'B plan changed'; END IF;
 IF has_table_privilege('authenticated','public.cloud_resource_plans','UPDATE') OR has_column_privilege('authenticated','public.cloud_resource_plans','owner_id','INSERT') OR has_column_privilege('authenticated','public.cloud_resource_plans','created_at','INSERT') THEN RAISE EXCEPTION 'Privilege leaked'; END IF;
END $final$;
