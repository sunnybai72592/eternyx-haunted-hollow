-- Run after exact protected CBT migrations and production reconciliation, offline only.
CREATE FUNCTION public.education_ci_expect_denied(p_sql text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$ BEGIN BEGIN EXECUTE p_sql; EXCEPTION WHEN insufficient_privilege THEN RETURN; END; RAISE EXCEPTION 'Expected authorization denial'; END $$;
CREATE FUNCTION public.education_ci_expect_invalid(p_sql text) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$ BEGIN BEGIN EXECUTE p_sql; EXCEPTION WHEN invalid_parameter_value THEN RETURN; END; RAISE EXCEPTION 'Expected input rejection'; END $$;
DO $$ DECLARE t text; c record; role_name text; BEGIN
 FOREACH t IN ARRAY ARRAY['teachers','tests','questions','options','user_attempts','user_answers'] LOOP
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
   IF has_table_privilege(role_name,'public.'||t,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES') THEN RAISE EXCEPTION 'Residual broad table privilege: % %',t,role_name; END IF;
   FOR c IN SELECT attname FROM pg_attribute WHERE attrelid=to_regclass('public.'||t) AND attnum>0 AND NOT attisdropped LOOP
    IF has_column_privilege(role_name,'public.'||t,c.attname,'INSERT,UPDATE,REFERENCES') OR (role_name='anon' AND has_column_privilege(role_name,'public.'||t,c.attname,'SELECT')) THEN RAISE EXCEPTION 'Residual column privilege'; END IF;
   END LOOP;
  END LOOP;
 END LOOP;
 IF has_column_privilege('authenticated','public.tests','access_password_hash','SELECT') OR has_column_privilege('authenticated','public.options','is_correct','SELECT') OR has_column_privilege('authenticated','public.user_attempts','student_id','UPDATE') THEN RAISE EXCEPTION 'Sensitive legacy privilege'; END IF;
END $$;
SET ROLE authenticated;
SET request.jwt.claim.sub='00000000-0000-4000-8000-000000000006';
DO $$ BEGIN
 IF EXISTS(SELECT id FROM public.tests WHERE id='10000000-0000-4000-8000-000000000001') OR EXISTS(SELECT id FROM public.user_attempts WHERE id='20000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Legacy teacher policy bypass'; END IF;
END $$;
SELECT public.education_ci_expect_denied($q$SELECT access_password_hash FROM public.tests$q$);
SELECT public.education_ci_expect_denied($q$UPDATE public.user_attempts SET student_id=NULL$q$);
SET request.jwt.claim.sub='00000000-0000-4000-8000-000000000005';
DO $$ BEGIN IF EXISTS(SELECT id FROM public.tests WHERE id='10000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Unenrolled published test exposed'; END IF; END $$;
SET request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';
DO $$ BEGIN IF NOT EXISTS(SELECT id FROM public.user_attempts WHERE id='20000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Legacy attempt owner lost read'; END IF; IF public.education_student_verified_result('20000000-0000-4000-8000-000000000001')->>'grade_status'='finalized' THEN RAISE EXCEPTION 'Legacy score incorrectly promoted'; END IF; END $$;
SET request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
SELECT public.admin_approve_education_instructor('00000000-0000-4000-8000-000000000002','Approved instructor A');
SELECT public.admin_approve_education_instructor('00000000-0000-4000-8000-000000000003','Approved instructor B');
RESET ROLE;
\echo PASS: legacy bypass denial, safe owner reads, no direct mutation or bulk grants
