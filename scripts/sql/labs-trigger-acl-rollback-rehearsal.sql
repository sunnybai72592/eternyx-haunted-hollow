-- Rollback-only candidate; never an automatic migration.
-- Independently verify Staging destination and explicit approval.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='15s';
DO $guard$
DECLARE x record; f oid; original_acl jsonb; remaining_acl jsonb;
BEGIN
 IF current_database()<>'postgres' OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR current_user<>'postgres' OR session_user<>current_user
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_ingress_login')
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_ingress_call' AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls)
 OR NOT EXISTS(SELECT 1 FROM public.ctf_range_provider WHERE singleton_id=1 AND NOT enabled AND NOT ingress_approved AND max_active_sessions=0)
 OR NOT EXISTS(SELECT 1 FROM public.ctf_hosted_spend_policy WHERE singleton_id=1 AND NOT enabled)
 OR NOT EXISTS(SELECT 1 FROM public.ctf_http_assessment_policy WHERE singleton_id=1 AND NOT enabled)
 OR EXISTS(SELECT 1 FROM public.ctf_range_sessions WHERE status IN('queued','provisioning','running','stopping'))
 OR EXISTS(SELECT 1 FROM public.ctf_range_worker_lease WHERE expires_at>clock_timestamp())
 OR EXISTS(SELECT 1 FROM public.ctf_range_access_grants WHERE revoked_at IS NULL AND expires_at>clock_timestamp())
 THEN RAISE EXCEPTION 'Trigger ACL rehearsal guard refused'; END IF;
 FOR x IN SELECT * FROM (VALUES
 ('set_pentest_engagement_updated_at','pentest_engagements','pentest_engagements_set_updated_at',19),
 ('docker_release_event_before_insert','docker_release_review_events','docker_release_history_compute_hash',7),
 ('docker_release_event_prevent_mutation','docker_release_review_events','docker_release_history_no_updates',27)
 ) AS expected(fn,relation,trigger_name,trigger_type) LOOP
  f:=to_regprocedure('public.'||x.fn||'()');
  IF f IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_language l ON l.oid=p.prolang
   WHERE p.oid=f AND p.proowner=(SELECT oid FROM pg_roles WHERE rolname='postgres')
   AND p.prorettype='trigger'::regtype AND p.prokind='f' AND p.provolatile='v' AND NOT p.prosecdef
   AND l.lanname='plpgsql' AND p.proconfig=ARRAY['search_path=""'])
  THEN RAISE EXCEPTION 'Unreviewed trigger configuration'; END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgfoid=f AND NOT tgisinternal)<>1 OR NOT EXISTS(SELECT 1 FROM pg_trigger
   WHERE tgfoid=f AND tgrelid=to_regclass('public.'||x.relation) AND tgname=x.trigger_name
   AND tgtype=x.trigger_type AND tgenabled='O' AND NOT tgisinternal)
  THEN RAISE EXCEPTION 'Unreviewed trigger attachment'; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
   WHERE p.oid=f AND a.grantee=0 AND a.privilege_type='EXECUTE' AND NOT a.is_grantable)
  THEN RAISE EXCEPTION 'Expected PUBLIC grant missing'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r(name)
   WHERE NOT EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
    WHERE p.oid=f AND a.grantee=(SELECT oid FROM pg_roles WHERE rolname=r.name) AND a.privilege_type='EXECUTE'))
  THEN RAISE EXCEPTION 'Expected explicit application role grant missing'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.grantor,a.grantee,a.privilege_type,a.is_grantable),'[]'::jsonb) INTO original_acl
   FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=f AND a.grantee<>0;
  EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%I() FROM PUBLIC RESTRICT',x.fn);
  SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.grantor,a.grantee,a.privilege_type,a.is_grantable),'[]'::jsonb) INTO remaining_acl
   FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=f;
  IF original_acl IS DISTINCT FROM remaining_acl
   OR has_function_privilege('eternyx_labs_ingress_call',f,'EXECUTE')
   OR NOT has_function_privilege('anon',f,'EXECUTE')
   OR NOT has_function_privilege('authenticated',f,'EXECUTE')
   OR NOT has_function_privilege('service_role',f,'EXECUTE')
  THEN RAISE EXCEPTION 'Targeted ACL preservation failed'; END IF;
 END LOOP;
END $guard$;
SELECT jsonb_build_object('schema','eternyx.labs.trigger-acl-rehearsal.v1',
 'publicExecuteRemovedWithinTransaction',3,'explicitApplicationGrantsPreserved',true,
 'activationAuthorized',false,'permanentChangeAuthorized',false);
ROLLBACK;
