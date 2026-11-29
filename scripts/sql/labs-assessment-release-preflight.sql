-- Execute only inside the reviewed staging-only deployment transaction.
-- No fixture deletion or existing row mutation.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
SELECT pg_catalog.pg_advisory_xact_lock(20261122,340);
-- Refuse concurrent worker takeover or provider/spend enabling.
LOCK TABLE public.ctf_range_worker_lease,public.ctf_range_provider,
  public.ctf_hosted_spend_policy IN SHARE ROW EXCLUSIVE MODE;
DO $$
DECLARE t text; f text;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.ctf_range_provider WHERE singleton_id=1
   AND NOT enabled AND NOT ingress_approved AND max_active_sessions=0
   AND max_starts_per_24h=0 AND max_reserved_minutes_per_24h=0)
 OR NOT EXISTS (SELECT 1 FROM public.ctf_hosted_spend_policy WHERE singleton_id=1
   AND NOT enabled AND max_single_session_micro_usd=0 AND max_24h_micro_usd=0
   AND max_reservations_per_24h=0)
 THEN RAISE EXCEPTION 'LABS release requires zero-default provider and spending'; END IF;
 IF EXISTS (SELECT 1 FROM public.ctf_range_sessions WHERE status IN ('queued','provisioning','running','stopping'))
 OR EXISTS (SELECT 1 FROM public.ctf_range_worker_lease WHERE expires_at>clock_timestamp())
 OR EXISTS (SELECT 1 FROM public.ctf_range_access_grants WHERE revoked_at IS NULL AND expires_at>clock_timestamp())
 THEN RAISE EXCEPTION 'LABS release requires quiescent range'; END IF;
 FOREACH t IN ARRAY ARRAY['ctf_http_assessment_policy','ctf_http_assessment_observations','ctf_http_assessment_results'] LOOP
  IF to_regclass('public.'||t) IS NOT NULL THEN RAISE EXCEPTION 'Assessment relation already exists'; END IF;
 END LOOP;
 FOREACH f IN ARRAY ARRAY['ctf_http_record_observation','ctf_http_submit_assessment','ctf_http_read_assessment'] LOOP
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=f)
  THEN RAISE EXCEPTION 'Assessment function already exists'; END IF;
 END LOOP;
END $$;
