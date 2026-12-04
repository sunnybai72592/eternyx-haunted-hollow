-- Disposable PostgreSQL 17 only; not a deployment migration.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='15s';
DO $guard$
BEGIN
 IF current_database()<>'postgres' OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR current_setting('eternyx.labs_disposable_rehearsal',true) IS DISTINCT FROM 'phase93-local-only'
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_ingress_login')
 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_ingress_call' AND NOT rolcanlogin AND NOT rolinherit
 AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication)
 OR to_regprocedure('eternyx_labs_assessment_private.check_runtime_grant(uuid,uuid,text,text,uuid,text)') IS NULL
 THEN RAISE EXCEPTION 'Restricted login rehearsal guard refused'; END IF;
END $guard$;
CREATE ROLE eternyx_labs_ingress_login NOLOGIN INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION CONNECTION LIMIT 1 PASSWORD NULL VALID UNTIL '1970-01-01 00:00:00+00';
GRANT eternyx_labs_ingress_call TO eternyx_labs_ingress_login WITH ADMIN FALSE, INHERIT TRUE, SET FALSE;
DO $audit$
DECLARE login_oid oid; caller_oid oid; fn oid; obj record;
BEGIN
 SELECT oid INTO STRICT login_oid FROM pg_roles WHERE rolname='eternyx_labs_ingress_login' AND NOT rolcanlogin
 AND rolinherit AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication
 AND rolconnlimit=1 AND rolvaliduntil<=clock_timestamp();
 SELECT oid INTO STRICT caller_oid FROM pg_roles WHERE rolname='eternyx_labs_ingress_call';
 IF NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=login_oid AND roleid=caller_oid AND inherit_option AND NOT admin_option AND NOT set_option)
 OR EXISTS(SELECT 1 FROM pg_auth_members WHERE member=login_oid AND roleid<>caller_oid)
 OR EXISTS(SELECT 1 FROM pg_roles WHERE oid NOT IN(login_oid,caller_oid) AND pg_has_role(login_oid,oid,'MEMBER'))
 OR NOT pg_has_role(login_oid,caller_oid,'USAGE') OR pg_has_role(login_oid,caller_oid,'SET')
 THEN RAISE EXCEPTION 'Restricted login membership drift'; END IF;
 IF NOT has_schema_privilege(login_oid,'eternyx_labs_assessment_private','USAGE')
 OR has_schema_privilege(login_oid,'eternyx_labs_assessment_private','CREATE')
 THEN RAISE EXCEPTION 'Restricted login schema boundary drift'; END IF;
 fn:=to_regprocedure('eternyx_labs_assessment_private.check_runtime_grant(uuid,uuid,text,text,uuid,text)');
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=fn AND prosecdef
 AND proowner=(SELECT oid FROM pg_roles WHERE rolname='eternyx_labs_ingress_owner') AND 'search_path=""'=ANY(proconfig))
 THEN RAISE EXCEPTION 'Restricted function owner or security configuration drift'; END IF;
 FOR obj IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='eternyx_labs_assessment_private' LOOP
 IF has_function_privilege(login_oid,obj.oid,'EXECUTE') IS DISTINCT FROM (obj.oid=fn)
 THEN RAISE EXCEPTION 'Unexpected private function access'; END IF;
 END LOOP;
 FOR obj IN SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN('r','p','v','m','f')
 AND (n.nspname='eternyx_labs_assessment_private' OR (n.nspname='public' AND left(c.relname,4)='ctf_')) LOOP
 IF has_table_privilege(login_oid,obj.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_any_column_privilege(login_oid,obj.oid,'SELECT,INSERT,UPDATE,REFERENCES')
 THEN RAISE EXCEPTION 'Unexpected direct Labs record access'; END IF;
 END LOOP;
END $audit$;
SELECT jsonb_build_object('schema','eternyx.labs.restricted-login-rehearsal.v1','roleNoLogin',true,'membershipVerified',true,
 'privateFunctionsVerified',true,'labsRecordAccessDenied',true,'activationAuthorized',false);
ROLLBACK;
DO $rollback$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_ingress_login')
 THEN RAISE EXCEPTION 'Restricted login rollback failed'; END IF;
END $rollback$;
