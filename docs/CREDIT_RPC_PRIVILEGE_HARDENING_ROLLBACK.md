# Rollback and recovery — 20261215000000 credit-RPC and privilege hardening

This document covers undoing `20261215000000_credit_rpc_and_privilege_hardening`
and recovering safely if an apply goes wrong. **Nothing here has been
executed.** These are operator procedures for a future, explicitly approved
window.

## 1. What can be rolled back, and how fully

The forward migration makes these changes:

1. **Privileges on functions** (Sections A, B, C), **relations** (Section D) and
   **view reloptions** (Section E). Before changing an object, the forward
   migration records that object's exact pre-change state in a private capture
   table, `supabase_migrations.privilege_hardening_acl_20261215000000`:
   `acl aclitem[]` (every grantee including `PUBLIC`, every privilege bit and
   grant option) and, for relations/views, `reloptions text[]`. Inserts use
   `ON CONFLICT DO NOTHING`, so idempotent re-applies never overwrite the first
   pre-migration snapshot. The capture table is revoked from
   `PUBLIC`/`anon`/`authenticated` and is never exposed through `public`/PostgREST.
2. **Migration record.** The forward migration inserts the
   `supabase_migrations.schema_migrations` row for `20261215000000`.

The rollback restores every captured object **exactly**:

1. It revokes the current ACL from every current grantee, then re-grants the
   captured ACL per grantee/privilege, including `WITH GRANT OPTION` where it
   was present. A `NULL` captured ACL means the object used the owner default
   (`acldefault('f'|'r', owner)`), which is what is restored.
2. For views, it restores the captured `security_invoker` reloption: `RESET`
   when the capture had none, otherwise `SET` to the captured boolean.
3. A verification block re-reads every object and raises an exception if any
   captured grant or the view `security_invoker` value differs, so the
   transaction cannot commit a partial restore.
4. It drops the capture table and deletes the
   `supabase_migrations.schema_migrations` row.

No application data is created, deleted or rewritten by the forward migration or
the rollback, so a rollback is always data-safe.

**Fallback when the capture table is absent.** If the rollback runs without the
capture table (older deploy, or the table was manually dropped), it falls back
to the historical default posture: `GRANT ALL ON FUNCTION … TO anon,
authenticated, service_role` on the Section A/B routines, `GRANT ALL ON TABLE …
TO anon` on the 42 relations, and `RESET (security_invoker)` on the three views.
That fallback is documented and tested, but exact restore requires the capture
table written by the forward migration.

## 2. Optional pre-apply capture (defence in depth)

The forward migration captures exact ACLs and reloptions itself. As an
independent operator-side record (recommended for production), you may also
snapshot the current grants:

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
3. Verify the restore. The rollback restores the **exact captured pre-apply
   state**, so the expected values differ by environment. On a
   production-shaped database (the disposable harness), the captured state had
   anon grants and no `security_invoker`:

   ```sql
   -- production-shaped expectation: anon EXECUTE restored on the credit RPCs
   select has_function_privilege('anon','public.grant_tool_credits(uuid,integer,text,text)','EXECUTE');
   -- production-shaped expectation: anon SELECT restored on the three views
   select has_table_privilege('anon','public.service_request_journal','SELECT');
   -- production-shaped expectation: owner-rights behaviour restored
   select coalesce(array_to_string(reloptions,','),'') from pg_class where oid='public.service_request_journal'::regclass;
   ```

   On an already-hardened database (staging), the captured state was already
   hardened, so these return `false`, `false`, and `security_invoker=true`.
   Verify staging by diffing the post-rollback snapshots against the pre-apply
   snapshots instead (staging runbook §5); an empty diff is the pass condition.

   In both cases the migration row and capture table are gone:

   ```sql
   select count(*) from supabase_migrations.schema_migrations where version='20261215000000';
   select to_regclass('supabase_migrations.privilege_hardening_acl_20261215000000');
   ```

**Warning.** A rollback re-introduces the P0-1 anonymous credit-RPC exposure and
the P1 anonymous privileges **only where the captured pre-state had them**
(production-shaped databases). Staging's captured pre-state is already hardened,
so rolling staging back does not create anonymous exposure. Only roll back to
recover from a defective apply, and re-apply the corrected forward migration
immediately afterwards. Never run the rollback without the capture table and the
`20261215000000` history row: the capture-absent fallback grants `anon` access.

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
`6b`, which asserts that anon grants are restored and `security_invoker` is
cleared on the production-shaped baseline and that the migration record is
removed. This has **not** been run against production or staging; only the
disposable harness exercises it, so treat any additional local verification as
non-authoritative until it is captured as a reproducible step in the workflow.

**Staging vs production expectation.** The rollback always restores the exact
captured pre-apply state. The disposable harness replays a production-shaped
baseline, so there the restored state has anon grants and cleared
`security_invoker`. Staging's captured pre-state is already hardened, so the
same rollback returns the hardened posture (anon denied, `security_invoker=true`)
and must be verified against the pre-apply snapshots rather than the
production-shaped expectations. On staging, never run the rollback without the
capture table and the `20261215000000` history row; the capture-absent fallback
grants `anon` access and is prohibited there.
