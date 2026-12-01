-- Only inside the guarded dormant upgrade transaction.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
SELECT pg_catalog.pg_advisory_xact_lock(20261122,340);
LOCK TABLE public.ctf_range_worker_lease,public.ctf_range_provider,public.ctf_hosted_spend_policy,
 public.ctf_range_sessions,public.ctf_range_access_grants,public.ctf_http_assessment_policy,
 public.ctf_http_assessment_observations,public.ctf_http_assessment_results IN SHARE ROW EXCLUSIVE MODE;
DO $guard$
BEGIN
 IF EXISTS(SELECT 1 FROM public.ctf_range_sessions WHERE status IN ('queued','provisioning','running','stopping'))
 OR EXISTS(SELECT 1 FROM public.ctf_range_worker_lease WHERE expires_at>clock_timestamp())
 OR EXISTS(SELECT 1 FROM public.ctf_range_access_grants WHERE revoked_at IS NULL AND expires_at>clock_timestamp())
 THEN RAISE EXCEPTION 'Private upgrade requires quiescent range'; END IF;
 IF to_regnamespace('eternyx_labs_assessment_private') IS NOT NULL
 OR to_regprocedure('public.ctf_http_record_fenced_observation(uuid,uuid,text,text,jsonb,text,text,text,uuid)') IS NOT NULL
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN (
 'eternyx_labs_observe_owner','eternyx_labs_grade_owner','eternyx_labs_observe_call','eternyx_labs_grade_call',
 'eternyx_labs_challenge_call','eternyx_labs_ingress_owner','eternyx_labs_ingress_call'))
 THEN RAISE EXCEPTION 'Private upgrade requires pristine role and schema inventory'; END IF;
END $guard$;
-- Capture existing rows only; no data changes or digest disclosure.
CREATE TEMP TABLE labs_private_upgrade_snapshot(table_name text PRIMARY KEY,digest text NOT NULL) ON COMMIT DROP;
DO $snapshot$
DECLARE t text; d text;
BEGIN
 FOREACH t IN ARRAY ARRAY['ctf_range_worker_lease','ctf_range_provider','ctf_hosted_spend_policy',
 'ctf_range_sessions','ctf_range_access_grants','ctf_http_assessment_policy','ctf_http_assessment_observations','ctf_http_assessment_results'] LOOP
 EXECUTE format('SELECT md5(coalesce(string_agg(to_jsonb(x)::text,E''\\n'' ORDER BY to_jsonb(x)::text COLLATE "C"),'''')) FROM public.%I x',t) INTO d;
 INSERT INTO pg_temp.labs_private_upgrade_snapshot VALUES(t,d);
 END LOOP;
END $snapshot$;
