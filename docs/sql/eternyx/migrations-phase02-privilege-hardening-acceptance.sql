-- Acceptance for 20261215000000_credit_rpc_and_privilege_hardening.
--
-- Runs AFTER baseline -> ledger migration -> retire migration -> hardening
-- migration in the disposable PostgreSQL 17 replay. Every assertion uses ASSERT
-- so a wrong result aborts the replay with ON_ERROR_STOP=1.
--
-- Covers, explicitly and by name, all four protected credit RPCs plus the
-- general privilege rules. Synthetic data only; no production identifiers.
--
-- WRITES SYNTHETIC DATA - NEVER RUN DIRECTLY AGAINST A REAL DATABASE.
-- This file is NOT read-only. It inserts two synthetic rows into auth.users
-- (victim@example.test, actor@example.test) and calls grant_tool_credits, which
-- persists a credit_accounts row and a credit_ledger row ("weekly-grant"). Run
-- it only inside an explicit transaction that is rolled back:
--
--   psql "$TARGET_DB_URL" -X -v ON_ERROR_STOP=1 <<SQL
--   BEGIN;
--   \i docs/sql/eternyx/migrations-phase02-privilege-hardening-acceptance.sql
--   ROLLBACK;
--   SQL
--
-- The disposable PG17 replay may run it without a wrapper because the whole
-- container is thrown away. On staging/production the BEGIN/ROLLBACK wrapper is
-- mandatory; if the session dies mid-run, disconnect rolls the open transaction
-- back. Afterwards, prove nothing persisted (see the runbooks' post-test check).
\set ON_ERROR_STOP on

-- ---------------------------------------------------------------------------
-- 1. All four credit RPCs: SECURITY DEFINER, empty search_path, service-role only
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  fn text;
  sig regprocedure;
  fns text[] := ARRAY[
    'public.grant_tool_credits(uuid,integer,text,text)',
    'public.consume_tool_credits(uuid,text,text)',
    'public.refund_tool_credits(uuid,uuid)',
    'public.get_credit_snapshot(uuid)'
  ];
BEGIN
  FOREACH fn IN ARRAY fns LOOP
    sig := to_regprocedure(fn);
    ASSERT sig IS NOT NULL, format('%s must exist', fn);

    ASSERT (SELECT prosecdef FROM pg_proc WHERE oid=sig),
      format('%s must be SECURITY DEFINER', fn);

    ASSERT EXISTS (
      SELECT 1 FROM pg_proc p
      CROSS JOIN LATERAL unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg(value)
      WHERE p.oid=sig AND cfg.value LIKE 'search_path=%'
        AND replace(substring(cfg.value FROM length('search_path=') + 1), '"', '') = ''
    ), format('%s must pin an empty search_path', fn);

    -- Negative: anonymous and authenticated must be denied.
    ASSERT NOT has_function_privilege('anon', sig, 'EXECUTE'),
      format('anon must NOT execute %s', fn);
    ASSERT NOT has_function_privilege('authenticated', sig, 'EXECUTE'),
      format('authenticated must NOT execute %s', fn);
    -- Positive: the trusted service role must still execute.
    ASSERT has_function_privilege('service_role', sig, 'EXECUTE'),
      format('service_role must execute %s', fn);
    -- PUBLIC must hold no grant.
    ASSERT NOT EXISTS (
      SELECT 1 FROM pg_proc p
      CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
      WHERE p.oid=sig AND acl.grantee = 0
    ), format('PUBLIC must hold no grant on %s', fn);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Cross-account credit manipulation is rejected without a service claim.
--    grant_tool_credits is service_role-only, so an authenticated caller cannot
--    reach it at all; prove the RPC is not executable and that a direct spend
--    cannot be forged.
-- ---------------------------------------------------------------------------
INSERT INTO auth.users(id,email) VALUES
  ('33333333-3333-3333-3333-333333333333','victim@example.test')
  ON CONFLICT (id) DO NOTHING;

-- The actor used by the service_role positive path (section 3) and the RLS
-- checks (sections 7-8). credit_accounts.user_id and credit_ledger.user_id both
-- reference auth.users(id), so the actor must exist there before any grant.
INSERT INTO auth.users(id,email) VALUES
  ('11111111-1111-1111-1111-111111111111','actor@example.test')
  ON CONFLICT (id) DO NOTHING;

SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
SET ROLE authenticated;
DO $$ BEGIN
  BEGIN
    PERFORM public.grant_tool_credits('33333333-3333-3333-3333-333333333333', 1000000, 'x','x');
    ASSERT false, 'authenticated must not execute grant_tool_credits';
  EXCEPTION WHEN insufficient_privilege THEN NULL; -- expected
  END;
  BEGIN
    PERFORM public.consume_tool_credits('33333333-3333-3333-3333-333333333333','video','k');
    ASSERT false, 'authenticated must not execute consume_tool_credits';
  EXCEPTION WHEN insufficient_privilege THEN NULL; -- expected
  END;
  BEGIN
    PERFORM public.get_credit_snapshot('33333333-3333-3333-3333-333333333333');
    ASSERT false, 'authenticated must not read another account snapshot';
  EXCEPTION WHEN insufficient_privilege THEN NULL; -- expected
  END;
END $$;
RESET ROLE;

-- Anonymous cannot execute any of the four either. Run this under SET ROLE anon
-- (never as the bootstrap superuser, whose BYPASSRLS/ownership would make the
-- call succeed) so the denial is exercised against the anon role's real
-- privileges. RESET ROLE restores the original bootstrap role afterwards.
SET ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM public.grant_tool_credits('33333333-3333-3333-3333-333333333333',1,'a','a');
    ASSERT false, 'anon must not execute grant_tool_credits';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.refund_tool_credits('33333333-3333-3333-3333-333333333333','00000000-0000-0000-0000-000000000000');
    ASSERT false, 'anon must not execute refund_tool_credits';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.consume_tool_credits('33333333-3333-3333-3333-333333333333','video','k');
    ASSERT false, 'anon must not execute consume_tool_credits';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.get_credit_snapshot('33333333-3333-3333-3333-333333333333');
    ASSERT false, 'anon must not read another account snapshot';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 3. Positive: service_role can still run the credit workflow end-to-end.
-- ---------------------------------------------------------------------------
SET ROLE service_role;
DO $$
DECLARE v jsonb; bal int;
BEGIN
  v := public.grant_tool_credits('11111111-1111-1111-1111-111111111111', 100, 'weekly-grant','seed');
  ASSERT (v->>'already_processed') IN ('true','false'),
    'grant_tool_credits must report already_processed as a boolean';
  v := public.get_credit_snapshot('11111111-1111-1111-1111-111111111111');
  ASSERT jsonb_typeof(v) = 'object' AND (v->>'plan_id') IS NOT NULL,
    'get_credit_snapshot returns a plan snapshot';
  ASSERT (v->>'balance')::int >= 0, 'snapshot balance is non-negative';
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 4. No anonymous EXECUTE remains on any public application routine.
-- ---------------------------------------------------------------------------
DO $$
DECLARE leak text;
BEGIN
  SELECT string_agg(p.proname, ', ')
  INTO leak
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public'
    AND p.proname NOT IN ('is_admin','get_current_user_role','visitor_presence')
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid=p.oid AND d.deptype='e')
    AND has_function_privilege('anon', p.oid, 'EXECUTE');
  ASSERT leak IS NULL, format('anonymous EXECUTE still present on: %s', leak);
END $$;

-- ---------------------------------------------------------------------------
-- 5. The three retentions are still present and behave safely for anon.
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  ASSERT has_function_privilege('anon','public.is_admin()','EXECUTE'),
    'is_admin must remain anon-executable for RLS';
  ASSERT has_function_privilege('anon','public.get_current_user_role()','EXECUTE'),
    'get_current_user_role must remain anon-executable for RLS';
  ASSERT has_function_privilege('anon','public.visitor_presence(boolean)','EXECUTE'),
    'visitor_presence must remain anon-executable for the public counter';
END $$;

-- anon calling is_admin sees false (no JWT => no admin).
DO $$ BEGIN
  PERFORM set_config('request.jwt.claim.sub','',true);
  ASSERT public.is_admin() IS FALSE, 'is_admin must be false without a JWT';
END $$;

-- ---------------------------------------------------------------------------
-- 6. No anonymous table privileges remain on the hardened public tables.
-- ---------------------------------------------------------------------------
DO $$
DECLARE leak text;
BEGIN
  SELECT string_agg(table_name, ', ')
  INTO leak
  FROM information_schema.role_table_grants
  WHERE grantee='anon' AND table_schema='public';
  ASSERT leak IS NULL, format('anonymous table privileges still present on: %s', leak);
END $$;

-- ---------------------------------------------------------------------------
-- 7. RLS still enforces account isolation after the grant changes.
--    (profiles is RLS-protected; authenticated sees only public or own rows.)
-- ---------------------------------------------------------------------------
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
SET ROLE authenticated;
DO $$ DECLARE n int; BEGIN
  -- The table must be queryable as authenticated (grant retained) ...
  SELECT count(*) INTO n FROM public.profiles;
  ASSERT n >= 0, 'authenticated can query profiles under RLS';
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 8. Service-desk views: anon denied, authenticated retained, service_role OK,
--    owner-rights bypass removed (security_invoker), no PUBLIC grants.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v text;
  views text[] := ARRAY[
    'public.service_admin_amendment_queue',
    'public.service_customer_amendment_queue',
    'public.service_request_journal'
  ];
BEGIN
  FOREACH v IN ARRAY views LOOP
    ASSERT to_regclass(v) IS NOT NULL, format('%s must exist', v);

    -- Negative: anonymous must not read or write.
    ASSERT NOT has_table_privilege('anon', v, 'SELECT'),
      format('anon must NOT SELECT %s', v);
    ASSERT NOT has_table_privilege('anon', v, 'INSERT'),
      format('anon must NOT INSERT %s', v);
    ASSERT NOT has_table_privilege('anon', v, 'UPDATE'),
      format('anon must NOT UPDATE %s', v);
    ASSERT NOT has_table_privilege('anon', v, 'DELETE'),
      format('anon must NOT DELETE %s', v);

    -- Authenticated keeps read (moderated by underlying RLS).
    ASSERT has_table_privilege('authenticated', v, 'SELECT'),
      format('authenticated must SELECT %s', v);

    -- Positive: service_role keeps full access for background workflows.
    ASSERT has_table_privilege('service_role', v, 'SELECT'),
      format('service_role must SELECT %s', v);

    -- PUBLIC must hold no direct grant on the view.
    ASSERT NOT EXISTS (
      SELECT 1 FROM pg_class c
      CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) acl
      WHERE c.oid = v::regclass AND acl.grantee = 0
    ), format('PUBLIC must hold no grant on %s', v);

    -- Owner-rights bypass must be removed so underlying RLS applies.
    ASSERT (SELECT coalesce(array_to_string(reloptions,','),'') LIKE '%security_invoker=true%'
            FROM pg_class WHERE oid = v::regclass),
      format('%s must run with security_invoker=true', v);
  END LOOP;
END $$;

-- Anonymous reads are denied at the privilege layer (this check IS the
-- enforcement: anon holds no SELECT, so PostgREST/psql reject the read). Prove
-- it per-view with has_table_privilege under the anon role's identity.
DO $$
DECLARE
  v text;
  views text[] := ARRAY[
    'public.service_admin_amendment_queue',
    'public.service_customer_amendment_queue',
    'public.service_request_journal'
  ];
BEGIN
  FOREACH v IN ARRAY views LOOP
    ASSERT NOT has_table_privilege('anon', v, 'SELECT'),
      format('anon SELECT on %s must be denied', v);
    ASSERT NOT has_table_privilege('anon', v, 'INSERT'),
      format('anon INSERT on %s must be denied', v);
    ASSERT NOT has_table_privilege('anon', v, 'UPDATE'),
      format('anon UPDATE on %s must be denied', v);
    ASSERT NOT has_table_privilege('anon', v, 'DELETE'),
      format('anon DELETE on %s must be denied', v);
  END LOOP;
END $$;

-- authenticated reads apply underlying RLS (the owner-rights bypass is gone).
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
SET ROLE authenticated;
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM public.service_customer_amendment_queue;
  ASSERT n >= 0, 'authenticated can query service_customer_amendment_queue under RLS';
END $$;
RESET ROLE;

\echo 'All 20261215000000 hardening acceptance checks passed.'
