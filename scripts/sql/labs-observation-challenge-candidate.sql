-- REHEARSAL ONLY: apply after Phase 71 in disposable PG17.
-- Separate challenge issuance from observation submission. No remote activation.
BEGIN;
CREATE ROLE eternyx_labs_challenge_call NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
GRANT USAGE ON SCHEMA eternyx_labs_assessment_private TO eternyx_labs_challenge_call;
CREATE TABLE eternyx_labs_assessment_private.observation_challenges (
 session_id uuid PRIMARY KEY REFERENCES public.ctf_range_sessions(id) ON DELETE CASCADE,
 user_id uuid NOT NULL,
 bundle_sha text NOT NULL CHECK(bundle_sha ~ '^[a-f0-9]{64}$'),
 worker_owner text NOT NULL CHECK(worker_owner ~ '^[a-z][a-z0-9-]{2,39}$'),
 worker_fence uuid NOT NULL,
 nonce text NOT NULL UNIQUE CHECK(nonce ~ '^[a-f0-9]{64}$'),
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '60 seconds'),
 consumed_at timestamptz CHECK(consumed_at>=issued_at AND consumed_at<expires_at)
);
ALTER TABLE eternyx_labs_assessment_private.observation_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON eternyx_labs_assessment_private.observation_challenges FROM PUBLIC,anon,authenticated,service_role,eternyx_labs_observe_call,eternyx_labs_grade_call,eternyx_labs_challenge_call;
GRANT SELECT,INSERT,UPDATE(consumed_at) ON eternyx_labs_assessment_private.observation_challenges TO eternyx_labs_observe_owner;
CREATE POLICY challenge_owner_read ON eternyx_labs_assessment_private.observation_challenges FOR SELECT TO eternyx_labs_observe_owner USING(true);
CREATE POLICY challenge_owner_insert ON eternyx_labs_assessment_private.observation_challenges FOR INSERT TO eternyx_labs_observe_owner WITH CHECK(consumed_at IS NULL);
CREATE POLICY challenge_owner_consume ON eternyx_labs_assessment_private.observation_challenges FOR UPDATE TO eternyx_labs_observe_owner USING(consumed_at IS NULL) WITH CHECK(consumed_at IS NOT NULL);

CREATE FUNCTION eternyx_labs_assessment_private.issue_challenge(
 p_user uuid,p_session uuid,p_bundle text,p_worker_owner text,p_worker_fence uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l public.ctf_range_worker_lease%ROWTYPE;
 s public.ctf_range_sessions%ROWTYPE;
 p public.ctf_range_provider%ROWTYPE;
 a public.ctf_http_assessment_policy%ROWTYPE;
 t timestamptz; expiry timestamptz; challenge text;
 deny constant jsonb:='{"ok":false}';
BEGIN
 IF p_user IS NULL OR p_session IS NULL OR p_bundle IS NULL OR p_bundle !~ '^[a-f0-9]{64}$'
 OR p_worker_owner IS NULL OR p_worker_fence IS NULL THEN RETURN deny; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,340);
 SELECT * INTO l FROM public.ctf_range_worker_lease WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND OR l.owner_id IS DISTINCT FROM p_worker_owner OR l.fence_id IS DISTINCT FROM p_worker_fence THEN RETURN deny; END IF;
 SELECT * INTO s FROM public.ctf_range_sessions WHERE id=p_session AND user_id=p_user FOR UPDATE;
 IF NOT FOUND OR s.worker_fence_id IS DISTINCT FROM p_worker_fence OR s.claimed_at IS NULL
 OR s.provider_instance_ref IS DISTINCT FROM ('cr-'||pg_catalog.replace(p_session::text,'-','')) THEN RETURN deny; END IF;
 SELECT * INTO a FROM public.ctf_http_assessment_policy WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND THEN RETURN deny; END IF;
 SELECT * INTO p FROM public.ctf_range_provider WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND THEN RETURN deny; END IF;
 t:=pg_catalog.clock_timestamp();
 IF l.expires_at IS NULL OR l.expires_at<=t OR s.status<>'running' OR s.started_at IS NULL OR s.started_at>t OR s.expires_at<=t
 OR a.enabled IS DISTINCT FROM true OR a.reviewed_bundle_sha IS DISTINCT FROM p_bundle
 OR p.enabled IS DISTINCT FROM true OR p.ingress_approved IS DISTINCT FROM true OR p.max_active_sessions<1
 OR p.last_heartbeat_at IS NULL OR p.last_heartbeat_at<=t-interval '60 seconds' OR p.last_heartbeat_at>t+interval '5 seconds'
 THEN RETURN deny; END IF;
 expiry:=least(t+interval '60 seconds',l.expires_at,s.expires_at);
 challenge:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.gen_random_uuid()::text||pg_catalog.gen_random_uuid()::text,'UTF8')),'hex');
 INSERT INTO eternyx_labs_assessment_private.observation_challenges(session_id,user_id,bundle_sha,worker_owner,worker_fence,nonce,issued_at,expires_at)
 VALUES(p_session,p_user,p_bundle,p_worker_owner,p_worker_fence,challenge,t,expiry) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN deny; END IF;
 RETURN pg_catalog.jsonb_build_object('ok',true,'nonce',challenge,'expiresAt',expiry);
END; $$;
ALTER FUNCTION eternyx_labs_assessment_private.issue_challenge(uuid,uuid,text,text,uuid) OWNER TO eternyx_labs_observe_owner;
REVOKE ALL ON FUNCTION eternyx_labs_assessment_private.issue_challenge(uuid,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated,service_role,eternyx_labs_observe_call,eternyx_labs_grade_call;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.issue_challenge(uuid,uuid,text,text,uuid) TO eternyx_labs_challenge_call;

-- Replace the only callable observation wrapper. A valid observation and
-- its challenge consumption commit together or neither can commit.
CREATE OR REPLACE FUNCTION eternyx_labs_assessment_private.record_fenced(
 p_user uuid,p_session uuid,p_bundle text,p_transcript text,p_facts jsonb,p_instance text,p_nonce text,
 p_worker_owner text,p_worker_fence uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c eternyx_labs_assessment_private.observation_challenges%ROWTYPE; t timestamptz;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,340);
 SELECT * INTO c FROM eternyx_labs_assessment_private.observation_challenges WHERE session_id=p_session FOR UPDATE;
 IF NOT FOUND OR c.consumed_at IS NOT NULL OR c.user_id IS DISTINCT FROM p_user
 OR c.bundle_sha IS DISTINCT FROM p_bundle OR c.worker_owner IS DISTINCT FROM p_worker_owner
 OR c.worker_fence IS DISTINCT FROM p_worker_fence OR c.nonce IS DISTINCT FROM p_nonce
 OR c.expires_at<=pg_catalog.clock_timestamp() THEN RETURN false; END IF;
 IF public.ctf_http_record_fenced_observation(p_user,p_session,p_bundle,p_transcript,p_facts,p_instance,p_nonce,p_worker_owner,p_worker_fence) IS DISTINCT FROM true
 THEN RETURN false; END IF;
 t:=pg_catalog.clock_timestamp();
 IF t>=c.expires_at THEN RAISE EXCEPTION 'Observation challenge expired during admission'; END IF;
 UPDATE eternyx_labs_assessment_private.observation_challenges SET consumed_at=t WHERE session_id=p_session AND consumed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Observation challenge consumption failed'; END IF;
 RETURN true;
END; $$;
COMMIT;
