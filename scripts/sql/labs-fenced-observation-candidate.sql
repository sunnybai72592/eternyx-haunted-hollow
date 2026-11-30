-- REHEARSAL ONLY. Never deploy or activate by applying this PR.
-- Add a worker-lease bound admission path. Existing service_role is still
-- trusted and has direct record privileges; independent signer and narrower
-- credentials are required before a real provider is enabled.
BEGIN;
CREATE FUNCTION public.ctf_http_record_fenced_observation(
 p_user uuid,p_session uuid,p_bundle text,p_transcript text,p_facts jsonb,p_instance text,p_nonce text,
 p_worker_owner text,p_worker_fence uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE lease public.ctf_range_worker_lease%ROWTYPE;
 s public.ctf_range_sessions%ROWTYPE;
 t timestamptz;
BEGIN
 IF p_user IS NULL OR p_session IS NULL OR p_worker_fence IS NULL
 OR p_worker_owner IS NULL OR p_worker_owner !~ '^[a-z][a-z0-9-]{2,39}$'
 OR p_instance IS DISTINCT FROM ('cr-'||pg_catalog.replace(p_session::text,'-',''))
 THEN RETURN false; END IF;
 -- Same lock order as worker inventory/claims; prevent concurrent takeover.
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,340);
 SELECT * INTO lease FROM public.ctf_range_worker_lease WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND OR lease.owner_id IS DISTINCT FROM p_worker_owner OR lease.fence_id IS DISTINCT FROM p_worker_fence
 THEN RETURN false; END IF;
 SELECT * INTO s FROM public.ctf_range_sessions WHERE id=p_session AND user_id=p_user FOR UPDATE;
 IF NOT FOUND OR s.worker_fence_id IS DISTINCT FROM p_worker_fence
 OR s.provider_instance_ref IS DISTINCT FROM p_instance OR s.claimed_at IS NULL
 THEN RETURN false; END IF;
 -- Acquire remaining admission locks before reading the real clock.
 PERFORM 1 FROM public.ctf_http_assessment_policy WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM public.ctf_range_provider WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 t:=pg_catalog.clock_timestamp();
 IF lease.expires_at IS NULL OR lease.expires_at<=t OR s.status<>'running'
 OR s.started_at IS NULL OR s.started_at>t OR s.expires_at<=t THEN RETURN false; END IF;
 RETURN public.ctf_http_record_observation(p_user,p_session,p_bundle,p_transcript,p_facts,p_instance,p_nonce);
END; $$;
REVOKE ALL ON FUNCTION public.ctf_http_record_fenced_observation(uuid,uuid,text,text,jsonb,text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ctf_http_record_fenced_observation(uuid,uuid,text,text,jsonb,text,text,text,uuid) TO service_role;
COMMIT;
