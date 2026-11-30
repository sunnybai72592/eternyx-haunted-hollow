-- REHEARSAL ONLY: after the Phase 70 candidate in a disposable PG17.
-- No hosted deployment, login credentials, schema exposure or activation.
BEGIN;
CREATE ROLE eternyx_labs_observe_owner NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE eternyx_labs_grade_owner NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE eternyx_labs_observe_call NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE eternyx_labs_grade_call NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE SCHEMA eternyx_labs_assessment_private;
REVOKE ALL ON SCHEMA eternyx_labs_assessment_private FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA eternyx_labs_assessment_private TO eternyx_labs_observe_call,eternyx_labs_grade_call,eternyx_labs_observe_owner,eternyx_labs_grade_owner;
GRANT USAGE ON SCHEMA public TO eternyx_labs_observe_owner,eternyx_labs_grade_owner;
-- Keep core INVOKER routines internal. No broad service credential can
-- directly call the legacy record/grade/read functions or insert records.
REVOKE ALL ON public.ctf_http_assessment_policy,public.ctf_http_assessment_observations,public.ctf_http_assessment_results FROM service_role;
REVOKE ALL (singleton_id) ON public.ctf_http_assessment_policy FROM service_role;
REVOKE ALL ON FUNCTION public.ctf_http_record_observation(uuid,uuid,text,text,jsonb,text,text),
 public.ctf_http_record_fenced_observation(uuid,uuid,text,text,jsonb,text,text,text,uuid),
 public.ctf_http_submit_assessment(uuid,uuid,text,jsonb),
 public.ctf_http_read_assessment(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ctf_http_record_observation(uuid,uuid,text,text,jsonb,text,text),
 public.ctf_http_record_fenced_observation(uuid,uuid,text,text,jsonb,text,text,text,uuid) TO eternyx_labs_observe_owner;
GRANT EXECUTE ON FUNCTION public.ctf_http_submit_assessment(uuid,uuid,text,jsonb),
 public.ctf_http_read_assessment(uuid,uuid),
 public.ctf_range_check_access_grant(uuid,uuid,text) TO eternyx_labs_grade_owner;
-- Row locks need SELECT and an UPDATE privilege. The owners get only a
-- key column for the lock and an UPDATE policy that forbids new row values.
-- The roles cannot log in, and no runtime caller is a member of either.
GRANT SELECT,UPDATE(id) ON public.ctf_range_sessions TO eternyx_labs_observe_owner,eternyx_labs_grade_owner;
GRANT SELECT,UPDATE(singleton_id) ON public.ctf_range_provider,public.ctf_http_assessment_policy TO eternyx_labs_observe_owner,eternyx_labs_grade_owner;
GRANT SELECT,UPDATE(singleton_id) ON public.ctf_range_worker_lease TO eternyx_labs_observe_owner;
GRANT SELECT,UPDATE(session_id) ON public.ctf_range_access_grants TO eternyx_labs_grade_owner;
DO $policies$
DECLARE t text; roles text;
BEGIN
 FOREACH t IN ARRAY ARRAY['ctf_range_sessions','ctf_range_provider','ctf_http_assessment_policy','ctf_range_worker_lease','ctf_range_access_grants'] LOOP
  roles:=CASE t WHEN 'ctf_range_worker_lease' THEN 'eternyx_labs_observe_owner'
    WHEN 'ctf_range_access_grants' THEN 'eternyx_labs_grade_owner'
    ELSE 'eternyx_labs_observe_owner,eternyx_labs_grade_owner' END;
  EXECUTE format('CREATE POLICY labs_rehearsal_lock_read ON public.%I FOR SELECT TO %s USING (true)',t,roles);
  EXECUTE format('CREATE POLICY labs_rehearsal_lock_only ON public.%I FOR UPDATE TO %s USING (true) WITH CHECK (false)',t,roles);
 END LOOP;
END $policies$;
GRANT SELECT,INSERT ON public.ctf_http_assessment_observations TO eternyx_labs_observe_owner;
GRANT SELECT ON public.ctf_http_assessment_observations TO eternyx_labs_grade_owner;
GRANT SELECT,INSERT ON public.ctf_http_assessment_results TO eternyx_labs_grade_owner;
CREATE POLICY labs_rehearsal_observation_read ON public.ctf_http_assessment_observations FOR SELECT TO eternyx_labs_observe_owner,eternyx_labs_grade_owner USING(true);
CREATE POLICY labs_rehearsal_observation_insert ON public.ctf_http_assessment_observations FOR INSERT TO eternyx_labs_observe_owner WITH CHECK(true);
CREATE POLICY labs_rehearsal_result_read ON public.ctf_http_assessment_results FOR SELECT TO eternyx_labs_grade_owner USING(true);
CREATE POLICY labs_rehearsal_result_insert ON public.ctf_http_assessment_results FOR INSERT TO eternyx_labs_grade_owner WITH CHECK(true);

-- Fixed-shape private wrappers; not exposed through the browser/Data API.
-- Owner identity is trusted server-side, not derived from browser input here.
CREATE FUNCTION eternyx_labs_assessment_private.record_fenced(
 p_user uuid,p_session uuid,p_bundle text,p_transcript text,p_facts jsonb,p_instance text,p_nonce text,
 p_worker_owner text,p_worker_fence uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.ctf_http_record_fenced_observation(p_user,p_session,p_bundle,p_transcript,p_facts,p_instance,p_nonce,p_worker_owner,p_worker_fence);
$$;
CREATE FUNCTION eternyx_labs_assessment_private.submit_grade(p_user uuid,p_session uuid,p_grant_hash text,p_answers jsonb) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT public.ctf_http_submit_assessment(p_user,p_session,p_grant_hash,p_answers);
$$;
CREATE FUNCTION eternyx_labs_assessment_private.read_grade(p_user uuid,p_session uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.ctf_http_read_assessment(p_user,p_session);
$$;
ALTER FUNCTION eternyx_labs_assessment_private.record_fenced(uuid,uuid,text,text,jsonb,text,text,text,uuid) OWNER TO eternyx_labs_observe_owner;
ALTER FUNCTION eternyx_labs_assessment_private.submit_grade(uuid,uuid,text,jsonb) OWNER TO eternyx_labs_grade_owner;
ALTER FUNCTION eternyx_labs_assessment_private.read_grade(uuid,uuid) OWNER TO eternyx_labs_grade_owner;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA eternyx_labs_assessment_private FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.record_fenced(uuid,uuid,text,text,jsonb,text,text,text,uuid) TO eternyx_labs_observe_call;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.submit_grade(uuid,uuid,text,jsonb),eternyx_labs_assessment_private.read_grade(uuid,uuid) TO eternyx_labs_grade_call;
COMMIT;
