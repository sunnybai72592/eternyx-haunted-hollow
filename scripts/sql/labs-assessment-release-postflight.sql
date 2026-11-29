-- Atomic catalog checks, before the transaction commits.
DO $$
DECLARE t text; f text; role_name text; c record; fn oid;
BEGIN
 FOREACH t IN ARRAY ARRAY['ctf_http_assessment_policy','ctf_http_assessment_observations','ctf_http_assessment_results'] LOOP
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid=to_regclass('public.'||t) AND relrowsecurity)
    THEN RAISE EXCEPTION 'Assessment RLS missing'; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
   IF has_table_privilege(role_name,'public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    THEN RAISE EXCEPTION 'Assessment table privilege exposed'; END IF;
   FOR c IN SELECT attname FROM pg_attribute WHERE attrelid=to_regclass('public.'||t) AND attnum>0 AND NOT attisdropped LOOP
    IF has_column_privilege(role_name,'public.'||t,c.attname,'SELECT,INSERT,UPDATE,REFERENCES')
      THEN RAISE EXCEPTION 'Assessment column privilege exposed'; END IF;
   END LOOP;
  END LOOP;
 END LOOP;
 FOREACH f IN ARRAY ARRAY['ctf_http_record_observation(uuid,uuid,text,text,jsonb,text,text)','ctf_http_submit_assessment(uuid,uuid,text,jsonb)','ctf_http_read_assessment(uuid,uuid)'] LOOP
  fn:=to_regprocedure('public.'||f);
  IF fn IS NULL OR has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('authenticated',fn,'EXECUTE')
    OR NOT has_function_privilege('service_role',fn,'EXECUTE')
    OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid=fn AND NOT prosecdef AND 'search_path=""'=ANY(proconfig))
    THEN RAISE EXCEPTION 'Assessment function privilege drift'; END IF;
 END LOOP;
 IF has_column_privilege('service_role','public.ctf_http_assessment_policy','enabled','UPDATE')
 OR has_column_privilege('service_role','public.ctf_http_assessment_policy','reviewed_bundle_sha','UPDATE')
 OR has_table_privilege('service_role','public.ctf_http_assessment_policy','INSERT,DELETE,TRUNCATE')
 OR NOT has_column_privilege('service_role','public.ctf_http_assessment_policy','singleton_id','UPDATE')
 THEN RAISE EXCEPTION 'Assessment policy activation privilege drift'; END IF;
 FOREACH t IN ARRAY ARRAY['ctf_http_assessment_observations','ctf_http_assessment_results'] LOOP
  IF NOT has_table_privilege('service_role','public.'||t,'SELECT')
  OR NOT has_table_privilege('service_role','public.'||t,'INSERT')
  OR has_table_privilege('service_role','public.'||t,'UPDATE,DELETE,TRUNCATE')
  THEN RAISE EXCEPTION 'Assessment record privilege drift'; END IF;
 END LOOP;
 IF (SELECT count(*) FROM public.ctf_http_assessment_policy)<>1
 OR NOT EXISTS (SELECT 1 FROM public.ctf_http_assessment_policy WHERE singleton_id=1 AND NOT enabled AND reviewed_bundle_sha IS NULL)
 OR EXISTS (SELECT 1 FROM public.ctf_http_assessment_observations)
 OR EXISTS (SELECT 1 FROM public.ctf_http_assessment_results)
 THEN RAISE EXCEPTION 'Assessment deployment is not dormant and empty'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.ctf_range_provider WHERE singleton_id=1 AND NOT enabled AND NOT ingress_approved
   AND max_active_sessions=0 AND max_starts_per_24h=0 AND max_reserved_minutes_per_24h=0)
 OR NOT EXISTS (SELECT 1 FROM public.ctf_hosted_spend_policy WHERE singleton_id=1 AND NOT enabled
   AND max_single_session_micro_usd=0 AND max_24h_micro_usd=0 AND max_reservations_per_24h=0)
 THEN RAISE EXCEPTION 'Existing default-off configuration changed'; END IF;
END $$;
