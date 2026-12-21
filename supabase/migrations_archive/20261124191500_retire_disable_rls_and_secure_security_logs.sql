-- Retire the privileged "disable RLS" capability and restore row level security.
--
-- Background:
--   * 20250902154309 created public.disable_rls_vulnerability_scans() as a
--     SECURITY DEFINER function that executed
--     "ALTER TABLE public.vulnerability_scans DISABLE ROW LEVEL SECURITY".
--     It was never revoked, and Postgres grants EXECUTE to PUBLIC by default,
--     so any client able to call rpc('disable_rls_vulnerability_scans') could
--     switch RLS off for that table.
--   * The paired "enable RLS" migration 20250902160015 is a zero byte file, so
--     the intended re-enable step was never applied by the migration history.
--   * The Edge Function that used to call it (supabase/functions/disable-rls)
--     is already retired and returns HTTP 410.
--
-- This migration removes the SQL capability entirely and re-establishes RLS.

-- 1. Remove the dangerous function and every dependent object.
DROP FUNCTION IF EXISTS public.disable_rls_vulnerability_scans();

-- 2. Re-enable row level security on the scan tables that can exist in the
--    deployed database. The legacy standalone schema (supabase-schema.sql)
--    creates public.vulnerability_scans, so guard on table existence.
DO $migration$
BEGIN
  IF to_regclass('public.vulnerability_scans') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.vulnerability_scans ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE public.vulnerability_scans FORCE ROW LEVEL SECURITY';

    EXECUTE 'DROP POLICY IF EXISTS users_select_own_vulnerability_scans ON public.vulnerability_scans';
    EXECUTE 'DROP POLICY IF EXISTS users_insert_own_vulnerability_scans ON public.vulnerability_scans';
    EXECUTE 'DROP POLICY IF EXISTS admins_all_vulnerability_scans ON public.vulnerability_scans';
    -- Policies installed by the legacy standalone schema.
    EXECUTE 'DROP POLICY IF EXISTS "Users can view their own vulnerability scans" ON public.vulnerability_scans';
    EXECUTE 'DROP POLICY IF EXISTS "Users can insert their own vulnerability scans" ON public.vulnerability_scans';

    EXECUTE $policy$
      CREATE POLICY users_select_own_vulnerability_scans ON public.vulnerability_scans
        FOR SELECT TO authenticated
        USING ((SELECT auth.uid()) = user_id)
    $policy$;

    EXECUTE $policy$
      CREATE POLICY users_insert_own_vulnerability_scans ON public.vulnerability_scans
        FOR INSERT TO authenticated
        WITH CHECK ((SELECT auth.uid()) = user_id)
    $policy$;

    EXECUTE $policy$
      CREATE POLICY admins_all_vulnerability_scans ON public.vulnerability_scans
        FOR ALL TO authenticated
        USING (public.is_admin())
        WITH CHECK (public.is_admin())
    $policy$;
  END IF;

  IF to_regclass('public.security_scans') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.security_scans ENABLE ROW LEVEL SECURITY';
  END IF;
END
$migration$;

-- security_logs is not present in every deployed database: the isolated staging
-- project predates it. Guard every security_logs statement on table existence so
-- this migration is a safe no-op where the table is absent, while still fully
-- hardening prod-shaped schemas. All DDL runs through EXECUTE inside the guard.

DO $migration$
BEGIN
  IF to_regclass('public.vulnerability_scans') IS NOT NULL THEN
    EXECUTE 'REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.vulnerability_scans FROM PUBLIC, anon, authenticated';
    -- Every read and write of these tables happens under a signed-in session.
    EXECUTE 'REVOKE ALL ON public.vulnerability_scans FROM anon';
  END IF;
  IF to_regclass('public.security_scans') IS NOT NULL THEN
    EXECUTE 'REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.security_scans FROM PUBLIC, anon, authenticated';
    EXECUTE 'REVOKE ALL ON public.security_scans FROM anon';
  END IF;

  IF to_regclass('public.security_logs') IS NULL THEN
    RETURN;
  END IF;

  -- Indexes are created so a pre-existing security_logs table gets them too.
  -- IF NOT EXISTS keeps this migration safe to re-run.
  EXECUTE 'CREATE INDEX IF NOT EXISTS security_logs_user_id_timestamp_idx ON public.security_logs (user_id, timestamp DESC)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS security_logs_severity_timestamp_idx ON public.security_logs (severity, timestamp DESC)';

  EXECUTE 'ALTER TABLE public.security_logs ENABLE ROW LEVEL SECURITY';

  -- RLS filters rows; the role still needs the table privilege to reach the
  -- policy. Reads are granted, writes stay revoked below.
  EXECUTE 'GRANT SELECT ON public.security_logs TO authenticated';

  -- Clients may read only their own trail. Administrators may read every trail.
  EXECUTE 'DROP POLICY IF EXISTS users_select_own_security_logs ON public.security_logs';
  EXECUTE $policy$
    CREATE POLICY users_select_own_security_logs ON public.security_logs
      FOR SELECT TO authenticated
      USING ((SELECT auth.uid()) = user_id)
  $policy$;

  EXECUTE 'DROP POLICY IF EXISTS admins_select_all_security_logs ON public.security_logs';
  EXECUTE $policy$
    CREATE POLICY admins_select_all_security_logs ON public.security_logs
      FOR SELECT TO authenticated
      USING (public.is_admin())
  $policy$;

  -- 4. Deny client inserts outright. The trusted ingestion Edge Function writes
  --    with the service role and derives severity and source address server side.
  EXECUTE 'REVOKE INSERT, UPDATE, DELETE ON public.security_logs FROM PUBLIC, anon, authenticated';
  EXECUTE 'REVOKE ALL ON TABLE public.security_logs FROM anon';

  -- 5. TRUNCATE is not filtered by row level security, so a role holding it can
  --    empty an audit table regardless of policies. Strip the table-wide
  --    privileges that no client role needs from every table touched above.
  EXECUTE 'REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.security_logs FROM PUBLIC, anon, authenticated';

  EXECUTE $comment$
    COMMENT ON TABLE public.security_logs IS
      'Trusted security audit trail. Rows are written only by the server-side ingestion path; client inserts are revoked.'
  $comment$;
END
$migration$;
