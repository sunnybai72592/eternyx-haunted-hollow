-- REHEARSAL ONLY. Apply after Phase 73 in disposable PostgreSQL 17.
BEGIN;
CREATE ROLE eternyx_labs_ingress_owner NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE eternyx_labs_ingress_call NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
GRANT USAGE ON SCHEMA public TO eternyx_labs_ingress_owner;
GRANT USAGE ON SCHEMA eternyx_labs_assessment_private TO eternyx_labs_ingress_owner,eternyx_labs_ingress_call;
CREATE TABLE eternyx_labs_assessment_private.runtime_access_binding(
 session_id uuid PRIMARY KEY REFERENCES public.ctf_range_sessions(id) ON DELETE CASCADE,
 worker_owner text NOT NULL CHECK(worker_owner ~ '^[a-z][a-z0-9-]{2,39}$'),
 worker_fence uuid NOT NULL,
 instance_ref text NOT NULL,
 bound_at timestamptz NOT NULL
);
ALTER TABLE eternyx_labs_assessment_private.runtime_access_binding ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON eternyx_labs_assessment_private.runtime_access_binding FROM PUBLIC,anon,authenticated,service_role,eternyx_labs_ingress_call;
GRANT SELECT,INSERT ON eternyx_labs_assessment_private.runtime_access_binding TO eternyx_labs_ingress_owner;
CREATE POLICY runtime_binding_read ON eternyx_labs_assessment_private.runtime_access_binding FOR SELECT TO eternyx_labs_ingress_owner USING(true);
CREATE POLICY runtime_binding_insert ON eternyx_labs_assessment_private.runtime_access_binding FOR INSERT TO eternyx_labs_ingress_owner WITH CHECK(true);
GRANT SELECT ON public.ctf_range_sessions,public.ctf_range_provider,public.ctf_range_worker_lease,public.ctf_range_access_grants TO eternyx_labs_ingress_owner;
CREATE POLICY runtime_ingress_read ON public.ctf_range_sessions FOR SELECT TO eternyx_labs_ingress_owner USING(true);
CREATE POLICY runtime_ingress_read ON public.ctf_range_provider FOR SELECT TO eternyx_labs_ingress_owner USING(true);
CREATE POLICY runtime_ingress_read ON public.ctf_range_worker_lease FOR SELECT TO eternyx_labs_ingress_owner USING(true);
CREATE POLICY runtime_ingress_read ON public.ctf_range_access_grants FOR SELECT TO eternyx_labs_ingress_owner USING(true);

-- First successful provisioning -> running transition binds the runtime.
-- Inventory takeover changes worker_fence_id for cleanup, not this ledger.
-- No backfill: pre-existing running rows must not silently become trusted.
CREATE FUNCTION eternyx_labs_assessment_private.bind_runtime_access() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l public.ctf_range_worker_lease%ROWTYPE; t timestamptz;
BEGIN
 IF OLD.status IS DISTINCT FROM 'provisioning' OR NEW.status IS DISTINCT FROM 'running' THEN RETURN NEW; END IF;
 SELECT * INTO l FROM public.ctf_range_worker_lease WHERE singleton_id=1;
 t:=pg_catalog.clock_timestamp();
 IF NOT FOUND OR l.owner_id IS NULL OR l.fence_id IS NULL OR l.expires_at<=t
 OR NEW.worker_fence_id IS DISTINCT FROM l.fence_id OR NEW.claimed_at IS NULL
 OR NEW.started_at IS NULL OR NEW.started_at>t OR NEW.expires_at<=t
 OR NEW.provider_instance_ref IS DISTINCT FROM ('cr-'||pg_catalog.replace(NEW.id::text,'-',''))
 THEN RAISE EXCEPTION 'Runtime binding refused'; END IF;
 INSERT INTO eternyx_labs_assessment_private.runtime_access_binding(session_id,worker_owner,worker_fence,instance_ref,bound_at)
 VALUES(NEW.id,l.owner_id,l.fence_id,NEW.provider_instance_ref,t);
 RETURN NEW;
END; $$;
ALTER FUNCTION eternyx_labs_assessment_private.bind_runtime_access() OWNER TO eternyx_labs_ingress_owner;
REVOKE ALL ON FUNCTION eternyx_labs_assessment_private.bind_runtime_access() FROM PUBLIC,anon,authenticated,service_role,eternyx_labs_ingress_call;
CREATE TRIGGER labs_runtime_binding AFTER UPDATE OF status ON public.ctf_range_sessions
FOR EACH ROW WHEN (OLD.status='provisioning' AND NEW.status='running')
EXECUTE FUNCTION eternyx_labs_assessment_private.bind_runtime_access();

-- The trusted server adapter supplies the runtime identity from its
-- bound configuration, never from learner-controlled fields.
CREATE FUNCTION eternyx_labs_assessment_private.check_runtime_grant(
 p_session uuid,p_user uuid,p_token_hash text,p_worker_owner text,p_worker_fence uuid,p_instance text)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 WITH moment AS MATERIALIZED (SELECT pg_catalog.clock_timestamp() AS t)
 SELECT EXISTS(
   SELECT 1 FROM public.ctf_range_access_grants g
   JOIN public.ctf_range_sessions s ON s.id=g.session_id AND s.user_id=g.user_id
   JOIN eternyx_labs_assessment_private.runtime_access_binding b ON b.session_id=s.id
   JOIN public.ctf_range_worker_lease l ON l.singleton_id=1
   JOIN public.ctf_range_provider p ON p.singleton_id=1
   CROSS JOIN moment m
   WHERE g.session_id=p_session AND g.user_id=p_user AND g.token_hash=p_token_hash
   AND p_token_hash ~ '^[a-f0-9]{64}$' AND g.revoked_at IS NULL
   AND g.issued_at<=m.t AND g.expires_at>m.t
   AND s.status='running' AND s.claimed_at IS NOT NULL AND s.started_at IS NOT NULL
   AND s.started_at<=m.t AND s.expires_at>m.t
   AND p_instance=('cr-'||pg_catalog.replace(p_session::text,'-',''))
   AND s.provider_instance_ref=p_instance AND b.instance_ref=p_instance
   AND b.bound_at<=m.t AND b.worker_owner=p_worker_owner AND b.worker_fence=p_worker_fence
   AND s.worker_fence_id=p_worker_fence AND l.owner_id=p_worker_owner AND l.fence_id=p_worker_fence AND l.expires_at>m.t
   AND p.enabled=true AND p.ingress_approved=true AND p.max_active_sessions>0
   AND p.last_heartbeat_at>m.t-interval '60 seconds' AND p.last_heartbeat_at<=m.t+interval '5 seconds'
 );
$$;
ALTER FUNCTION eternyx_labs_assessment_private.check_runtime_grant(uuid,uuid,text,text,uuid,text) OWNER TO eternyx_labs_ingress_owner;
REVOKE ALL ON FUNCTION eternyx_labs_assessment_private.check_runtime_grant(uuid,uuid,text,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role,eternyx_labs_observe_call,eternyx_labs_grade_call,eternyx_labs_challenge_call;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.check_runtime_grant(uuid,uuid,text,text,uuid,text) TO eternyx_labs_ingress_call;
COMMIT;
