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

-- 3. The security audit trail must be written by the server, not the browser.
--    Create the table when it is missing and lock down client writes so that
--    severity, event_type and source_ip can no longer be chosen by a caller.
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'log_severity') THEN
    CREATE TYPE public.log_severity AS ENUM ('info', 'warning', 'critical');
  END IF;

  IF to_regclass('public.security_logs') IS NULL THEN
    CREATE TABLE public.security_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      event_type text NOT NULL,
      message text NOT NULL DEFAULT '',
      severity public.log_severity NOT NULL DEFAULT 'info',
      source_ip text,
      timestamp timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX security_logs_user_id_timestamp_idx
      ON public.security_logs (user_id, timestamp DESC);
    CREATE INDEX security_logs_severity_timestamp_idx
      ON public.security_logs (severity, timestamp DESC);
  END IF;
END
$migration$;

ALTER TABLE public.security_logs ENABLE ROW LEVEL SECURITY;

-- RLS filters rows; the role still needs the table privilege to reach the
-- policy. Reads are granted, writes stay revoked below.
GRANT SELECT ON public.security_logs TO authenticated;

-- Clients may read only their own trail. Administrators may read every trail.
DROP POLICY IF EXISTS users_select_own_security_logs ON public.security_logs;
CREATE POLICY users_select_own_security_logs ON public.security_logs
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS admins_select_all_security_logs ON public.security_logs;
CREATE POLICY admins_select_all_security_logs ON public.security_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- 4. Deny client inserts outright. The trusted ingestion Edge Function writes
--    with the service role and derives severity and source address server side.
REVOKE INSERT, UPDATE, DELETE ON public.security_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.security_logs FROM anon;

COMMENT ON TABLE public.security_logs IS
  'Trusted security audit trail. Rows are written only by the server-side ingestion path; client inserts are revoked.';
