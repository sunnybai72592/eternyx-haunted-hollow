# Rollback and recovery — 20261215000000 credit-RPC and privilege hardening

This document covers undoing `20261215000000_credit_rpc_and_privilege_hardening`
and recovering safely if an apply goes wrong. **Nothing here has been
executed.** These are operator procedures for a future, explicitly approved
window.

## 1. What can be rolled back, and how fully

The forward migration makes four kinds of change:

1. **Privileges on functions** (Sections A, B, C). Rollback re-grants
   `GRANT ALL ON FUNCTION … TO anon, authenticated, service_role` on the
   explicitly listed routines (Sections A and B) and restores the project
   defaults for the Section C routines.
2. **Privileges on relations** (Section D). Rollback runs
   `GRANT ALL ON TABLE … TO anon` on the same 42 relations.
3. **View reloption** (Section E). Rollback runs
   `ALTER VIEW … RESET (security_invoker)` on the three views, restoring the
   original owner-rights behaviour.
4. **Migration record.** Rollback deletes the
   `supabase_migrations.schema_migrations` row for `20261215000000`.

No data is created, deleted or rewritten by the forward migration, so a rollback
is always data-safe.

**Partial-restore limitation.** Section C does not store a per-function byte
snapshot; it re-derives what `authenticated`/`service_role` had at apply time and
grants it back. The rollback script restores those routines to the *project
default* (`anon`, `authenticated`, `service_role` all EXECUTE), which matches
production's `pg_default_acl` state. If a routine had a non-default grant before
the apply, capture it first (see §2) and restore it by hand.

## 2. Pre-apply capture (strongly recommended)

Before applying in any environment, capture the exact current grants so a
byte-exact restore is always possible:

```sql
-- Save to an operator-controlled, non-committed file.
\copy (select p.oid::regprocedure as sig, p.proacl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' order by 1) to 'fn_acl_before.csv' csv
\copy (select c.oid::regclass as rel, c.relacl, c.reloptions from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p','v','m') order by 1) to 'rel_acl_before.csv' csv
```

## 3. Rollback procedure

The rollback file is
`supabase/migrations_rollback/20261215000000_credit_rpc_and_privilege_hardening_rollback.sql`.
It is **not** on the `supabase db push` path; run it manually in one transaction.

1. Confirm you are on the intended database:
   ```sql
   select current_database(), current_user;
   select version from supabase_migrations.schema_migrations where version='20261215000000';
   ```
2. Apply the rollback as a single transaction:
   ```bash
   psql "$TARGET_DB_URL" -X -v ON_ERROR_STOP=1 \
     -f supabase/migrations_rollback/20261215000000_credit_rpc_and_privilege_hardening_rollback.sql
   ```
3. Verify the restore:
   ```sql
   -- anon EXECUTE restored on the credit RPCs
   select has_function_privilege('anon','public.grant_tool_credits(uuid,integer,text,text)','EXECUTE');
   -- anon SELECT restored on the three views
   select has_table_privilege('anon','public.service_request_journal','SELECT');
   -- owner-rights behaviour restored
   select coalesce(array_to_string(reloptions,','),'') from pg_class where oid='public.service_request_journal'::regclass;
   -- migration row gone
   select count(*) from supabase_migrations.schema_migrations where version='20261215000000';
   ```

**Warning.** A rollback re-introduces the P0-1 anonymous credit-RPC exposure and
the P1 anonymous privileges. Only roll back to recover from a defective apply,
and re-apply the corrected forward migration immediately afterwards.

## 4. Recovery patterns

| Situation | Action |
|---|---|
| Apply failed mid-transaction | The migration is one `BEGIN`/`COMMIT`; a failure rolls the whole thing back. No partial state. Fix and re-run. |
| Apply succeeded but a legitimate workflow broke | Identify the routine/relation, confirm the caller should keep access, and issue a **targeted** `GRANT EXECUTE … TO authenticated` (never blanket `TO PUBLIC`). Prefer fixing the caller to use a service-role client. |
| A view returns too few rows after Section E | Expected if the view had been relied on to bypass RLS. Confirm the caller's identity is a member/owner per the underlying policy. If the bypass was intentional for a background job, move that job to `service_role`. |
| Need full rollback | §3. Then re-apply after the fix. |

## 5. Tested rollback path

The disposable PG17 replay workflow rehearses the rollback on every relevant PR:
apply → assert → re-apply (idempotency) → rollback → assert anon grants restored
and `security_invoker` cleared and the migration row deleted → re-apply →
re-assert. See `.github/workflows/migrations-pg17-disposable-replay.yml` step
`6b`. This has **not** been run against production or staging; only the
disposable CI harness exercises it.
