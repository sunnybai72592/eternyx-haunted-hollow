-- Read-only staging candidate. Verify destination independently before use.
-- Aggregate counts only; no account records or credential material.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='15s';
SET LOCAL lock_timeout='3s';
WITH identity AS (
 SELECT oid FROM pg_catalog.pg_roles WHERE rolname='eternyx_labs_ingress_call'
 AND NOT rolcanlogin AND NOT rolinherit AND NOT rolsuper AND NOT rolbypassrls
 AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication
), target AS (
 SELECT to_regprocedure('eternyx_labs_assessment_private.check_runtime_grant(uuid,uuid,text,text,uuid,text)') AS oid
), inventory AS (
 SELECT
 (SELECT count(*) FROM identity)=1 AS caller_valid,
 NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_ingress_login') AS login_absent,
 NOT EXISTS(SELECT 1 FROM identity i JOIN pg_roles r ON r.oid<>i.oid WHERE pg_has_role(i.oid,r.oid,'MEMBER')) AS caller_no_extra_membership,
 EXISTS(SELECT 1 FROM target t JOIN pg_proc p ON p.oid=t.oid JOIN pg_roles r ON r.oid=p.proowner
 WHERE p.prosecdef AND r.rolname='eternyx_labs_ingress_owner' AND 'search_path=""'=ANY(p.proconfig)) AS target_valid,
 EXISTS(SELECT 1 FROM identity i CROSS JOIN target t WHERE has_function_privilege(i.oid,t.oid,'EXECUTE')
 AND has_schema_privilege(i.oid,'eternyx_labs_assessment_private','USAGE')) AS target_callable,
 (SELECT count(*) FROM identity i CROSS JOIN pg_namespace n
 WHERE n.nspname NOT IN('pg_catalog','information_schema') AND left(n.nspname,3)<>'pg_'
 AND has_schema_privilege(i.oid,n.oid,'CREATE')) AS schema_create_count,
 (SELECT count(*) FROM identity i CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname NOT IN('pg_catalog','information_schema') AND left(n.nspname,3)<>'pg_'
 AND c.relkind IN('r','p','v','m','f') AND
 (has_table_privilege(i.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 OR has_any_column_privilege(i.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) AS relation_access_count,
 (SELECT count(*) FROM identity i CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname NOT IN('pg_catalog','information_schema') AND left(n.nspname,3)<>'pg_'
 AND c.relkind='S' AND has_sequence_privilege(i.oid,c.oid,'USAGE,SELECT,UPDATE')) AS sequence_access_count,
 (SELECT count(*) FROM identity i CROSS JOIN pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN target t
 WHERE n.nspname NOT IN('pg_catalog','information_schema') AND left(n.nspname,3)<>'pg_'
 AND p.oid IS DISTINCT FROM t.oid AND has_schema_privilege(i.oid,n.oid,'USAGE')
 AND has_function_privilege(i.oid,p.oid,'EXECUTE')) AS extra_callable_routines,
 (SELECT count(*) FROM pg_default_acl a CROSS JOIN LATERAL aclexplode(a.defaclacl) x WHERE x.grantee=0) AS explicit_public_default_grants,
 EXISTS(SELECT 1 FROM public.ctf_range_provider WHERE singleton_id=1 AND NOT enabled AND NOT ingress_approved AND max_active_sessions=0 AND max_starts_per_24h=0 AND max_reserved_minutes_per_24h=0) AS provider_dormant,
 EXISTS(SELECT 1 FROM public.ctf_hosted_spend_policy WHERE singleton_id=1 AND NOT enabled AND max_single_session_micro_usd=0 AND max_24h_micro_usd=0 AND max_reservations_per_24h=0) AS spend_dormant,
 EXISTS(SELECT 1 FROM public.ctf_http_assessment_policy WHERE singleton_id=1 AND NOT enabled) AS assessment_dormant,
 NOT EXISTS(SELECT 1 FROM public.ctf_range_sessions WHERE status IN('queued','provisioning','running','stopping')) AS sessions_quiescent,
 NOT EXISTS(SELECT 1 FROM public.ctf_range_worker_lease WHERE expires_at>clock_timestamp()) AS lease_quiescent,
 NOT EXISTS(SELECT 1 FROM public.ctf_range_access_grants WHERE revoked_at IS NULL AND expires_at>clock_timestamp()) AS grants_quiescent
)
SELECT jsonb_build_object('schema','eternyx.labs.ingress-privilege-audit.v1',
 'catalog',to_jsonb(i),'candidateBoundaryPassed',coalesce(caller_valid AND login_absent AND caller_no_extra_membership AND target_valid AND target_callable
 AND schema_create_count=0 AND relation_access_count=0 AND sequence_access_count=0 AND extra_callable_routines=0
 AND explicit_public_default_grants=0 AND provider_dormant AND spend_dormant AND assessment_dormant AND sessions_quiescent AND lease_quiescent AND grants_quiescent,false),
 'actualLoginVerified',false,'activationAuthorized',false,'hostIdentityVerified',false) FROM inventory i;
ROLLBACK;
