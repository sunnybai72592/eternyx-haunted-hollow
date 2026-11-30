-- ROLLBACK-ONLY; synthetic grade isolation, never learner execution evidence.
-- Explicit approval and verified Eternyx Staging project required for remote use.
-- Never enable provider, assessment, ingress or spend. No existing row updates.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
SELECT pg_catalog.pg_advisory_xact_lock(20261122,340);
LOCK TABLE public.ctf_range_worker_lease,public.ctf_range_provider,public.ctf_hosted_spend_policy,
 public.ctf_range_sessions,public.ctf_range_access_grants,public.ctf_http_assessment_policy,
 public.ctf_http_assessment_observations,public.ctf_http_assessment_results IN SHARE ROW EXCLUSIVE MODE;
DO $probe$
DECLARE a uuid; b uuid; sa uuid; sb uuid; stamp timestamptz:=clock_timestamp();
 missing constant uuid:='ffffffff-ffff-4fff-8fff-ffffffffffff';
 facts constant jsonb:='{"authorization-denial":403,"unknown-resource":404,"method-restriction":405,"allowed-method":"GET","cache-policy":"no-store","content-sniffing":"nosniff"}';
 deny constant jsonb:='{"ok":false,"reason":"unavailable"}';
 nonce_a text:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');
 nonce_b text:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');
 session_digest text; n integer;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.ctf_range_provider WHERE singleton_id=1 AND NOT enabled AND NOT ingress_approved
 AND max_active_sessions=0 AND max_starts_per_24h=0 AND max_reserved_minutes_per_24h=0)
 OR NOT EXISTS (SELECT 1 FROM public.ctf_hosted_spend_policy WHERE singleton_id=1 AND NOT enabled
 AND max_single_session_micro_usd=0 AND max_24h_micro_usd=0 AND max_reservations_per_24h=0)
 OR NOT EXISTS (SELECT 1 FROM public.ctf_http_assessment_policy WHERE singleton_id=1 AND NOT enabled AND reviewed_bundle_sha IS NULL)
 OR EXISTS (SELECT 1 FROM public.ctf_range_sessions WHERE status IN ('queued','provisioning','running','stopping'))
 OR EXISTS (SELECT 1 FROM public.ctf_range_worker_lease WHERE expires_at>clock_timestamp())
 OR EXISTS (SELECT 1 FROM public.ctf_range_access_grants WHERE revoked_at IS NULL AND expires_at>clock_timestamp())
 OR EXISTS (SELECT 1 FROM public.ctf_http_assessment_observations)
 OR EXISTS (SELECT 1 FROM public.ctf_http_assessment_results)
 THEN RAISE EXCEPTION 'Requires dormant, empty, quiescent assessment'; END IF;
 SELECT id INTO STRICT a FROM auth.users WHERE email='automation-test-a@example.com' AND email_confirmed_at IS NOT NULL AND is_anonymous=false AND role='authenticated';
 SELECT id INTO STRICT b FROM auth.users WHERE email='automation-test-b@example.com' AND email_confirmed_at IS NOT NULL AND is_anonymous=false AND role='authenticated';
 SELECT id INTO STRICT sa FROM public.ctf_range_sessions WHERE user_id=a AND status='stopped' AND started_at IS NULL AND provider_instance_ref IS NULL;
 SELECT id INTO STRICT sb FROM public.ctf_range_sessions WHERE user_id=b AND status='stopped' AND started_at IS NULL AND provider_instance_ref IS NULL;
 IF a=b OR sa=sb OR sa=missing OR sb=missing OR EXISTS(SELECT 1 FROM public.ctf_range_sessions WHERE id=missing) THEN RAISE EXCEPTION 'Distinct fixtures required'; END IF;
 SELECT md5(coalesce(string_agg(to_jsonb(s)::text,',' ORDER BY id),'')) INTO session_digest FROM public.ctf_range_sessions s;
 -- All fixture writes in one subtransaction. The ONLY success path raises
 -- a dedicated exception to roll the entire subtransaction back.
 BEGIN
  INSERT INTO public.ctf_http_assessment_observations(session_id,user_id,bundle_sha,instance_ref,observation_nonce,transcript_sha,observed_at,facts)
  VALUES(sa,a,repeat('a',64),'rollback-fixture-a',nonce_a,encode(sha256(convert_to(nonce_a||'transcript','UTF8')),'hex'),stamp,facts),
        (sb,b,repeat('b',64),'rollback-fixture-b',nonce_b,encode(sha256(convert_to(nonce_b||'transcript','UTF8')),'hex'),stamp,facts);
  INSERT INTO public.ctf_http_assessment_results(session_id,user_id,correct,total,submitted_at)
  VALUES(sa,a,2,6,stamp),(sb,b,5,6,stamp);
  EXECUTE 'SET LOCAL ROLE service_role';
  IF public.ctf_http_read_assessment(a,sa) IS DISTINCT FROM jsonb_build_object('ok',true,'sessionId',sa,'correct',2,'total',6,'submittedAt',stamp)
  OR public.ctf_http_read_assessment(b,sb) IS DISTINCT FROM jsonb_build_object('ok',true,'sessionId',sb,'correct',5,'total',6,'submittedAt',stamp)
  OR public.ctf_http_read_assessment(a,sb) IS DISTINCT FROM deny
  OR public.ctf_http_read_assessment(b,sa) IS DISTINCT FROM deny
  OR public.ctf_http_read_assessment(a,missing) IS DISTINCT FROM deny
  OR public.ctf_http_read_assessment(NULL,sa) IS DISTINCT FROM deny
  THEN RAISE EXCEPTION 'Populated grade read isolation failed'; END IF;
  IF public.ctf_http_submit_assessment(a,sa,repeat('c',64),facts) IS DISTINCT FROM deny
  OR public.ctf_http_record_observation(a,sa,repeat('a',64),repeat('d',64),facts,'rollback-fixture-a',repeat('e',64)) IS DISTINCT FROM false
  THEN RAISE EXCEPTION 'Dormant write unexpectedly admitted'; END IF;
  EXECUTE 'RESET ROLE';
  -- Verify actual database permission errors, not only catalog declarations.
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claim.sub',a::text,true);
  BEGIN
   EXECUTE 'SELECT count(*) FROM public.ctf_http_assessment_results' INTO n;
   RAISE EXCEPTION 'Authenticated A read private results';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
   PERFORM public.ctf_http_read_assessment(a,sa);
   RAISE EXCEPTION 'Authenticated A invoked private RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('request.jwt.claim.sub',b::text,true);
  BEGIN
   EXECUTE 'SELECT count(*) FROM public.ctf_http_assessment_observations' INTO n;
   RAISE EXCEPTION 'Authenticated B read private observations';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
   PERFORM public.ctf_http_read_assessment(b,sb);
   RAISE EXCEPTION 'Authenticated B invoked private RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  EXECUTE 'RESET ROLE';
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
   PERFORM public.ctf_http_read_assessment(a,sa);
   RAISE EXCEPTION 'Anonymous invoked private RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
   EXECUTE 'SELECT count(*) FROM public.ctf_http_assessment_results' INTO n;
   RAISE EXCEPTION 'Anonymous read private results';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION USING ERRCODE='ZX069',MESSAGE='intentional fixture rollback';
 EXCEPTION WHEN SQLSTATE 'ZX069' THEN
  NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.ctf_http_assessment_observations)
 OR EXISTS(SELECT 1 FROM public.ctf_http_assessment_results)
 OR session_digest IS DISTINCT FROM (SELECT md5(coalesce(string_agg(to_jsonb(s)::text,',' ORDER BY id),'')) FROM public.ctf_range_sessions s)
 THEN RAISE EXCEPTION 'Rollback or existing session preservation failed'; END IF;
 RAISE NOTICE 'PASS: two populated synthetic grades, four owner/missing/null denials, six private-access denials, dormant write refusal, fixture rollback';
END $probe$;
SELECT jsonb_build_object('schema','eternyx.labs.populated-grade-rollback.v1','syntheticGradeIsolationVerified',true,
 'databaseRoleEmulationOnly',true,'syntheticRowsRemaining',0,'hostedHttpGradeIsolationVerified',false,
 'learnerExecutionVerified',false,'providerActivationAllowed',false,'productionReleaseReady',false) AS receipt;
ROLLBACK;
