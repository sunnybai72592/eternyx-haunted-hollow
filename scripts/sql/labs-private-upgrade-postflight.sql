-- Verify actual final catalog and retained rows before transaction ends.
DO $verify$
DECLARE r text; t text; c record; f record; fn oid; d text;
 roles constant text[]:=ARRAY['eternyx_labs_observe_owner','eternyx_labs_grade_owner','eternyx_labs_observe_call',
 'eternyx_labs_grade_call','eternyx_labs_challenge_call','eternyx_labs_ingress_owner','eternyx_labs_ingress_call'];
 outsiders constant text[]:=ARRAY['anon','authenticated','service_role'];
 callers constant text[]:=ARRAY['eternyx_labs_observe_call','eternyx_labs_grade_call','eternyx_labs_challenge_call','eternyx_labs_ingress_call'];
BEGIN
 FOREACH r IN ARRAY roles LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r AND NOT rolcanlogin AND NOT rolinherit
   AND NOT rolbypassrls AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication)
  THEN RAISE EXCEPTION 'Private upgrade role boundary missing'; END IF;
 END LOOP;
 -- No candidate role retains CREATE on the private schema. The managed
 -- role creator's unavoidable bootstrap ADMIN-only memberships may remain,
 -- but must confer neither SET nor inherited object access.
 FOREACH r IN ARRAY roles LOOP
  IF has_schema_privilege(r,'eternyx_labs_assessment_private','CREATE') THEN RAISE EXCEPTION 'Temporary schema CREATE remains'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND NOT rolsuper) THEN
  FOREACH r IN ARRAY roles LOOP
   IF pg_has_role(current_user,r,'SET') OR pg_has_role(current_user,r,'USAGE') THEN RAISE EXCEPTION 'Managed role effective membership remains'; END IF;
  END LOOP;
 END IF;
 -- No application role or other candidate role may inherit an owner or caller.
 FOR c IN SELECT rolname FROM pg_roles WHERE rolname=ANY(outsiders||roles||ARRAY['authenticator']) LOOP
  FOREACH r IN ARRAY roles LOOP
   IF c.rolname<>r AND pg_has_role(c.rolname,r,'MEMBER') THEN RAISE EXCEPTION 'Private role membership drift'; END IF;
  END LOOP;
 END LOOP;
 FOREACH r IN ARRAY outsiders LOOP
  IF has_schema_privilege(r,'eternyx_labs_assessment_private','USAGE,CREATE') THEN RAISE EXCEPTION 'Private schema exposed'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticator') THEN
  IF has_schema_privilege('authenticator','eternyx_labs_assessment_private','USAGE,CREATE') THEN RAISE EXCEPTION 'Authenticator private schema access'; END IF;
 END IF;
 FOREACH t IN ARRAY ARRAY['observation_challenges','runtime_access_binding'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('eternyx_labs_assessment_private.'||t) AND relrowsecurity)
  THEN RAISE EXCEPTION 'Private table RLS missing'; END IF;
  FOREACH r IN ARRAY outsiders||callers LOOP
   IF has_table_privilege(r,'eternyx_labs_assessment_private.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
   OR has_any_column_privilege(r,'eternyx_labs_assessment_private.'||t,'SELECT,INSERT,UPDATE,REFERENCES')
   THEN RAISE EXCEPTION 'Private table privilege drift'; END IF;
  END LOOP;
  EXECUTE format('SELECT count(*) FROM eternyx_labs_assessment_private.%I',t) INTO d;
  IF d<>'0' THEN RAISE EXCEPTION 'Private runtime records unexpectedly populated'; END IF;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['ctf_http_assessment_policy','ctf_http_assessment_observations','ctf_http_assessment_results'] LOOP
  FOREACH r IN ARRAY outsiders||callers LOOP
   IF has_table_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
   OR has_any_column_privilege(r,'public.'||t,'SELECT,INSERT,UPDATE,REFERENCES')
   THEN RAISE EXCEPTION 'Legacy assessment record privilege drift'; END IF;
  END LOOP;
 END LOOP;
 FOR f IN SELECT * FROM (VALUES
 ('record_fenced(uuid,uuid,text,text,jsonb,text,text,text,uuid)','eternyx_labs_observe_owner','eternyx_labs_observe_call'),
 ('submit_grade(uuid,uuid,text,jsonb)','eternyx_labs_grade_owner','eternyx_labs_grade_call'),
 ('read_grade(uuid,uuid)','eternyx_labs_grade_owner','eternyx_labs_grade_call'),
 ('issue_challenge(uuid,uuid,text,text,uuid)','eternyx_labs_observe_owner','eternyx_labs_challenge_call'),
 ('check_runtime_grant(uuid,uuid,text,text,uuid,text)','eternyx_labs_ingress_owner','eternyx_labs_ingress_call'),
 ('bind_runtime_access()','eternyx_labs_ingress_owner',NULL)
 ) AS x(signature,owner_role,caller_role) LOOP
  fn:=to_regprocedure('eternyx_labs_assessment_private.'||f.signature);
  IF fn IS NULL OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=fn AND prosecdef
   AND proowner=(SELECT oid FROM pg_roles WHERE rolname=f.owner_role) AND 'search_path=""'=ANY(proconfig))
  THEN RAISE EXCEPTION 'Private function ownership or configuration drift'; END IF;
  FOREACH r IN ARRAY outsiders||callers LOOP
   IF has_function_privilege(r,fn,'EXECUTE') IS DISTINCT FROM coalesce(r=f.caller_role,false)
   THEN RAISE EXCEPTION 'Private function caller drift'; END IF;
  END LOOP;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['ctf_http_record_observation(uuid,uuid,text,text,jsonb,text,text)',
 'ctf_http_record_fenced_observation(uuid,uuid,text,text,jsonb,text,text,text,uuid)',
 'ctf_http_submit_assessment(uuid,uuid,text,jsonb)','ctf_http_read_assessment(uuid,uuid)'] LOOP
  fn:=to_regprocedure('public.'||t);
  IF fn IS NULL THEN RAISE EXCEPTION 'Legacy assessment function missing'; END IF;
  FOREACH r IN ARRAY outsiders||callers LOOP
   IF has_function_privilege(r,fn,'EXECUTE') THEN RAISE EXCEPTION 'Legacy assessment callable'; END IF;
  END LOOP;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.ctf_range_sessions'::regclass
 AND tgname='labs_runtime_binding' AND tgenabled='O' AND NOT tgisinternal
 AND tgfoid=to_regprocedure('eternyx_labs_assessment_private.bind_runtime_access()'))
 THEN RAISE EXCEPTION 'Runtime binding trigger missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ctf_http_assessment_policy WHERE singleton_id=1 AND NOT enabled AND reviewed_bundle_sha IS NULL)
 OR EXISTS(SELECT 1 FROM public.ctf_http_assessment_observations)
 OR EXISTS(SELECT 1 FROM public.ctf_http_assessment_results) THEN RAISE EXCEPTION 'Assessment not dormant'; END IF;
 FOR c IN SELECT * FROM pg_temp.labs_private_upgrade_snapshot LOOP
  EXECUTE format('SELECT md5(coalesce(string_agg(to_jsonb(x)::text,E''\\n'' ORDER BY to_jsonb(x)::text COLLATE "C"),'''')) FROM public.%I x',c.table_name) INTO d;
  IF d IS DISTINCT FROM c.digest THEN RAISE EXCEPTION 'Existing LABS rows changed'; END IF;
 END LOOP;
END $verify$;
SELECT jsonb_build_object('schema','eternyx.labs.private-upgrade-catalog.v1','privateRolesVerified',7,
 'privateFunctionsVerified',6,'existingRowsPreserved',true,'runtimeRowsCreated',0,
 'providerActivationAllowed',false,'hostedAcceptanceVerified',false,'productionReleaseReady',false) AS receipt;
