-- Disposable PostgreSQL 17 acceptance checks for the two unapplied migrations.
-- Runs AFTER: bootstrap -> baseline schema -> credit-ledger migration -> retire migration.
-- Every assertion uses ASSERT so a wrong result aborts the replay with ON_ERROR_STOP=1.
-- Synthetic data only; no production identifiers or secrets.
\set ON_ERROR_STOP on

-- ---------------------------------------------------------------------------
-- 0. Objects exist
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
          WHERE n.nspname='public' AND p.proname='list_my_credit_ledger') = 1,
    'list_my_credit_ledger must exist exactly once';
  ASSERT NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                     WHERE n.nspname='public' AND p.proname='disable_rls_vulnerability_scans'),
    'disable_rls_vulnerability_scans must be gone';
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid='public.vulnerability_scans'::regclass),
    'vulnerability_scans must have RLS enabled';
  ASSERT (SELECT relforcerowsecurity FROM pg_class WHERE oid='public.vulnerability_scans'::regclass),
    'vulnerability_scans must FORCE RLS';
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid='public.security_logs'::regclass),
    'security_logs must have RLS enabled';
END $$;

-- ---------------------------------------------------------------------------
-- 1. RPC security posture: SECURITY DEFINER, empty search_path
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  ASSERT (SELECT p.prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
          WHERE n.nspname='public' AND p.proname='list_my_credit_ledger'),
    'list_my_credit_ledger must be SECURITY DEFINER';
  -- PostgreSQL records SET search_path TO '' as either "search_path=" or the
  -- quoted "search_path="""; accept both, but require the value to be empty so
  -- the definer cannot be hijacked through a caller-controlled schema.
  ASSERT EXISTS (
    SELECT 1 FROM pg_proc p
    CROSS JOIN LATERAL unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg(value)
    JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='list_my_credit_ledger'
      AND cfg.value LIKE 'search_path=%'
      AND replace(substring(cfg.value FROM length('search_path=') + 1), '"', '') = ''
  ), 'list_my_credit_ledger must pin an empty search_path';
END $$;

-- ---------------------------------------------------------------------------
-- 2. Executable by authenticated only; no PUBLIC or anon grant
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  ASSERT NOT has_function_privilege('anon', 'public.list_my_credit_ledger(integer, timestamptz)', 'EXECUTE'),
    'anon must not execute list_my_credit_ledger';
  ASSERT has_function_privilege('authenticated', 'public.list_my_credit_ledger(integer, timestamptz)', 'EXECUTE'),
    'authenticated must execute list_my_credit_ledger';
  ASSERT NOT EXISTS (
    SELECT 1 FROM pg_proc p
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
    WHERE p.proname='list_my_credit_ledger' AND acl.grantee = 0
  ), 'PUBLIC must hold no grant on list_my_credit_ledger';
END $$;

-- ---------------------------------------------------------------------------
-- 3. Credit ledger consistency and user isolation
-- ---------------------------------------------------------------------------
-- This file is replayed twice (once after the first apply, once after the
-- idempotent re-apply). Reset the synthetic accounts first so the fixture is
-- idempotent; ON DELETE CASCADE clears profiles, ledger and audit rows.
DELETE FROM auth.users
 WHERE id IN ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222');

INSERT INTO auth.users(id,email) VALUES
  ('11111111-1111-1111-1111-111111111111','a@example.test'),
  ('22222222-2222-2222-2222-222222222222','b@example.test');

-- security_logs.user_id references public.user_profiles(id), which in turn
-- references auth.users(id). Production creates a profile per user via the
-- Supabase auth trigger; the synthetic bootstrap has no trigger, so seed the
-- profiles explicitly before inserting audit rows.
INSERT INTO public.user_profiles(id,email,username) VALUES
  ('11111111-1111-1111-1111-111111111111','a@example.test','user-a'),
  ('22222222-2222-2222-2222-222222222222','b@example.test','user-b');

INSERT INTO public.credit_ledger(user_id,idempotency_key,transaction_type,credits,balance_after,feature_key,source_key)
VALUES
  ('11111111-1111-1111-1111-111111111111','grant-a-1','grant',100,100,'grant','seed'),
  ('11111111-1111-1111-1111-111111111111','spend-a-1','spend',30,70,'video','seed'),
  ('22222222-2222-2222-2222-222222222222','grant-b-1','grant',50,50,'grant','seed');

-- User A sees only their own two rows.
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
SET ROLE authenticated;
DO $$ DECLARE v jsonb; BEGIN
  v := public.list_my_credit_ledger(50, NULL);
  ASSERT jsonb_typeof(v) = 'array', 'ledger returns a JSON array';
  ASSERT jsonb_array_length(v) = 2, 'user A must see exactly two rows';
  ASSERT (SELECT (e->>'credits')::int FROM jsonb_array_elements(v) e WHERE e->>'transaction_type'='grant') = 100,
    'user A grant must show 100 credits';
END $$;

-- User B sees only their own one row (no cross-account exposure).
RESET ROLE;
SET request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
SET ROLE authenticated;
DO $$ DECLARE v jsonb; BEGIN
  v := public.list_my_credit_ledger(50, NULL);
  ASSERT jsonb_array_length(v) = 1, 'user B must see exactly one row';
  ASSERT (v->0->>'user_id') IS NULL, 'ledger projection must not leak user_id';
  ASSERT (v->0->>'credits')::int = 50, 'user B grant must show 50 credits';
END $$;

-- limit clamping: huge clamps to <=200, zero clamps to 1.
RESET ROLE;
SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
SET ROLE authenticated;
DO $$ BEGIN
  ASSERT jsonb_array_length(public.list_my_credit_ledger(100000, NULL)) = 2,
    'huge limit is clamped but still returns existing rows';
  ASSERT jsonb_array_length(public.list_my_credit_ledger(0, NULL)) = 1,
    'zero limit clamps to 1';
END $$;
RESET ROLE;

-- Unauthenticated caller is rejected with the expected error.
DO $$ BEGIN
  PERFORM set_config('request.jwt.claim.sub','',true);
  BEGIN
    PERFORM public.list_my_credit_ledger(50, NULL);
    ASSERT false, 'unauthenticated call must raise';
  EXCEPTION WHEN others THEN
    ASSERT SQLERRM = 'Authentication required', 'unauthenticated call raises Authentication required';
  END;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Account isolation on security_logs + write denial
-- ---------------------------------------------------------------------------
INSERT INTO public.security_logs(user_id, event_type, severity, message)
VALUES
  ('11111111-1111-1111-1111-111111111111','login','info','a-row'),
  ('22222222-2222-2222-2222-222222222222','login','info','b-row');

SET request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
SET ROLE authenticated;
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM public.security_logs;
  ASSERT n = 1, format('user A must see exactly one security_log row, saw %s', n);
END $$;

DO $$ BEGIN
  BEGIN
    INSERT INTO public.security_logs(user_id, event_type, severity, message)
    VALUES ('11111111-1111-1111-1111-111111111111','tamper','info','x');
    ASSERT false, 'authenticated must not insert security_logs';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL; -- expected denial
  END;
END $$;
RESET ROLE;

-- ---------------------------------------------------------------------------
-- 5. Idempotency: the objects still resolve uniquely after (a second) replay
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
          WHERE n.nspname='public' AND p.proname='list_my_credit_ledger') = 1,
    'still exactly one list_my_credit_ledger after replay';
END $$;

\echo 'All disposable PostgreSQL 17 acceptance checks passed.'
