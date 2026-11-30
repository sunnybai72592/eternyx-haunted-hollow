-- Disposable PG17 only, after the reviewed Phase 8 SQL candidate.
SET ROLE authenticated;
SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
SET request.jwt.claim.is_anonymous='false';
INSERT INTO public.cloud_provider_connection_intents(provider,environment) VALUES('aws','staging');
DO $a$
BEGIN
 IF (SELECT count(*) FROM public.cloud_provider_connection_intents)<>1 THEN RAISE EXCEPTION 'A own intent missing'; END IF;
 BEGIN
  INSERT INTO public.cloud_provider_connection_intents(provider,environment) VALUES('aws','staging');
  RAISE EXCEPTION 'duplicate allowed';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.cloud_provider_connection_intents(provider,environment) VALUES('aws','production');
  RAISE EXCEPTION 'production allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.cloud_provider_connection_intents(owner_id,provider,environment) VALUES('22222222-2222-4222-8222-222222222222','azure','staging');
  RAISE EXCEPTION 'spoofed owner allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE public.cloud_provider_connection_intents SET provider='azure';
  RAISE EXCEPTION 'update allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $a$;
SET request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
DO $b$
BEGIN
 IF EXISTS(SELECT 1 FROM public.cloud_provider_connection_intents) THEN RAISE EXCEPTION 'A leaked to B'; END IF;
 DELETE FROM public.cloud_provider_connection_intents WHERE owner_id='11111111-1111-4111-8111-111111111111';
 IF FOUND THEN RAISE EXCEPTION 'foreign deletion'; END IF;
END $b$;
INSERT INTO public.cloud_provider_connection_intents(provider,environment) VALUES('aws','staging');
SET request.jwt.claim.is_anonymous='true';
DO $anon_auth$
BEGIN
 IF EXISTS(SELECT 1 FROM public.cloud_provider_connection_intents) THEN RAISE EXCEPTION 'anonymous auth session can read'; END IF;
 BEGIN
  INSERT INTO public.cloud_provider_connection_intents(provider,environment) VALUES('gcp','staging');
  RAISE EXCEPTION 'anonymous auth session can insert';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $anon_auth$;
RESET ROLE;
SET ROLE anon;
DO $anon$
BEGIN
 BEGIN
  PERFORM 1 FROM public.cloud_provider_connection_intents;
  RAISE EXCEPTION 'anon role can read';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $anon$;
RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.is_anonymous='false';
SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
DO $delete$
BEGIN
 IF (SELECT count(*) FROM public.cloud_provider_connection_intents)<>1 THEN RAISE EXCEPTION 'A isolated row missing'; END IF;
 DELETE FROM public.cloud_provider_connection_intents WHERE provider='aws' AND environment='staging';
 IF NOT FOUND THEN RAISE EXCEPTION 'A cannot remove own intent'; END IF;
END $delete$;
RESET ROLE;
DO $verify$
BEGIN
 IF (SELECT count(*) FROM public.cloud_provider_connection_intents)<>1 OR NOT EXISTS(SELECT 1 FROM public.cloud_provider_connection_intents WHERE owner_id='22222222-2222-4222-8222-222222222222') THEN RAISE EXCEPTION 'B intent changed'; END IF;
 IF has_table_privilege('authenticated','public.cloud_provider_connection_intents','UPDATE') OR has_column_privilege('authenticated','public.cloud_provider_connection_intents','owner_id','INSERT') OR has_column_privilege('authenticated','public.cloud_provider_connection_intents','created_at','INSERT') THEN RAISE EXCEPTION 'privilege leaked'; END IF;
END $verify$;
