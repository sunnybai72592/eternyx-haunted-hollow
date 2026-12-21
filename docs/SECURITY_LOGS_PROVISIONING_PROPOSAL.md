# Hardened `security_logs` / `log_severity` provisioning proposal

Status: **proposal only.** This document designs how to provision a hardened
`security_logs` table and `log_severity` enum where they are absent. **No object
is created** by the `20261215000000` migration or by this document. An operator
would run the reviewed SQL in a separate, explicitly approved migration.

## 1. Current state (measured 2026-12-20)

| Environment | `security_logs` | `log_severity` | RLS | anon SELECT | authenticated SELECT | authenticated MAINTAIN | policies |
|---|---|---|---|---|---|---|---|
| Production `wcncuarekaofmfurbtbh` | **exists** | enum exists (`info`,`warning`,`critical`) | enabled (not forced) | no | yes | **yes** | 2 |
| Staging `mhodwvypfbxafamkrgsk` | **absent** | absent | — | — | — | — | — |

Production's two policies:

* `admins_select_all_security_logs` — `TO authenticated` `USING is_admin()`.
* `users_select_own_security_logs` — `TO authenticated` `USING auth.uid() = user_id`.

Grants in production: `authenticated` SELECT (plus the inherited MAINTAIN);
`service_role` full; `postgres` full.

The trusted ingestion path
(`supabase/functions/_shared/security-events.ts`, documented in
`docs/TRUSTED_SECURITY_EVENT_INGESTION.md`) writes with the **service-role**
secret key after verifying the caller. Clients never write.

## 2. Goals

* Writes only from the trusted server path (`service_role`), never clients.
* Reads scoped: authenticated users see only their own rows; admins see all.
* RLS enabled **and forced** (so table owners are also subject to it).
* No `PUBLIC` / `anon` privileges.
* No `MAINTAIN`/`TRUNCATE`/`REFERENCES`/`TRIGGER` for `authenticated`.
* Idempotent, guarded on absence, so it is safe where the table already exists.

## 3. Proposed SQL (reviewed, not applied)

```sql
-- Only run in an approved migration. Guarded so it is a no-op where the table
-- already exists (production) and provisions it where absent (staging).
DO $prov$
BEGIN
  IF to_regtype('public.log_severity') IS NULL THEN
    CREATE TYPE public.log_severity AS ENUM ('info','warning','critical');
  END IF;

  IF to_regclass('public.security_logs') IS NULL THEN
    CREATE TABLE public.security_logs (
      id          bigint generated always as identity primary key,
      user_id     uuid references auth.users(id) on delete set null,
      event_type  text not null,
      severity    public.log_severity not null default 'info',
      detail      jsonb not null default '{}'::jsonb,
      created_at  timestamptz not null default now()
    );
  END IF;

  -- Indexes for the access patterns the policies serve.
  EXECUTE 'CREATE INDEX IF NOT EXISTS security_logs_user_id_created_idx ON public.security_logs (user_id, created_at DESC)';
  EXECUTE 'CREATE INDEX IF NOT EXISTS security_logs_severity_created_idx ON public.security_logs (severity, created_at DESC)';

  -- RLS on and forced (owner cannot bypass).
  EXECUTE 'ALTER TABLE public.security_logs ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE public.security_logs FORCE ROW LEVEL SECURITY';

  -- Read grants only; writes stay with service_role / postgres.
  EXECUTE 'REVOKE ALL ON TABLE public.security_logs FROM PUBLIC, anon';
  EXECUTE 'REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.security_logs FROM authenticated';
  EXECUTE 'GRANT SELECT ON TABLE public.security_logs TO authenticated';

  -- Policies (idempotent).
  EXECUTE 'DROP POLICY IF EXISTS users_select_own_security_logs ON public.security_logs';
  EXECUTE $p$ CREATE POLICY users_select_own_security_logs ON public.security_logs
              FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id) $p$;
  EXECUTE 'DROP POLICY IF EXISTS admins_select_all_security_logs ON public.security_logs';
  EXECUTE $p$ CREATE POLICY admins_select_all_security_logs ON public.security_logs
              FOR SELECT TO authenticated USING (public.is_admin()) $p$;

  EXECUTE 'COMMENT ON TABLE public.security_logs IS ''Trusted security audit trail. Rows are written only by the server-side ingestion path; client inserts are revoked.''';
END
$prov$;
```

## 4. Why each choice

* **`FORCE ROW LEVEL SECURITY`** — production currently has RLS enabled but not
  forced, so a table owner or a `SECURITY DEFINER` routine could bypass it. Forcing
  closes that.
* **`REVOKE … MAINTAIN FROM authenticated`** — production's
  `authenticated` currently holds `MAINTAIN` (from `pg_default_acl`). `MAINTAIN`
  allows `VACUUM`/`ANALYZE`/`REINDEX`/`CLUSTER`, unnecessary for browser users.
* **Writes to `service_role` only** — matches the documented ingestion design; the
  browser never writes security events.
* **`anon` excluded entirely** — there is no anonymous read path.
* **`user_id … on delete set null`** — keeps audit rows if an account is deleted,
  avoiding orphan references while preserving the trail.

## 5. Relationship to `20261215000000`

The privilege migration revokes `anon` on the 42 existing relations but does
**not** touch `security_logs` because it is not anon-accessible in production and
does not exist in staging. Provisioning `security_logs` on staging is a
**separate** change. If it is adopted, it should be its own forward migration
with its own acceptance test (RLS forced, no anon, no authenticated writes,
service-role ingestion works).

## 6. Open decisions for the reviewer

1. Column set — confirm against the existing production 7-column table before
   provisioning staging, so the two match.
2. Whether to also fix production's inherited `MAINTAIN` on `security_logs`
   (a targeted `REVOKE MAINTAIN … FROM authenticated`), which could be folded into
   a follow-up.
3. Whether to attach a partition/retention policy (the daily cron cleanup already
   prunes old rows per `AGENTS.md`; confirm they apply to `security_logs`).
