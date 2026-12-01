-- READ ONLY: run on the independently verified Eternyx Staging connection.
-- Requires the four reviewed worker scripts installed and operator identity known.
-- Never execute a worker from this script. No credentials or row data returned.
BEGIN READ ONLY;
SET LOCAL statement_timeout='5s';
DO $$ BEGIN
 IF to_regprocedure('public.education_worker_expire(integer)') IS NULL
 OR to_regprocedure('public.education_worker_grade_batch(integer)') IS NULL
 OR to_regprocedure('public.education_admin_worker_requeue(uuid,timestamptz,text)') IS NULL
 OR to_regprocedure('public.education_admin_worker_health()') IS NULL THEN RAISE EXCEPTION 'Dormant worker schema not ready'; END IF;
 IF has_function_privilege('anon','public.education_worker_expire(integer)','EXECUTE')
 OR has_function_privilege('authenticated','public.education_worker_grade_batch(integer)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.education_worker_grade_batch(integer)','EXECUTE')
 OR has_table_privilege('authenticated','public.education_worker_grade_retry','SELECT,INSERT,UPDATE,DELETE')
 OR has_table_privilege('service_role','public.education_worker_requeue_receipts','SELECT,INSERT,UPDATE,DELETE')
 THEN RAISE EXCEPTION 'Worker privilege mismatch'; END IF;
 IF (SELECT count(*) FROM auth.users u JOIN public.admin_users a ON a.user_id=u.id WHERE u.email='rls-education-operator@example.com')<>1 THEN RAISE EXCEPTION 'Dedicated staging operator unavailable'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub',(SELECT u.id::text FROM auth.users u JOIN public.admin_users a ON a.user_id=u.id WHERE u.email='rls-education-operator@example.com'),true) IS NOT NULL AS identity_bound;
SET LOCAL ROLE authenticated;
SELECT public.education_admin_worker_health() AS health;
RESET ROLE;
ROLLBACK;
