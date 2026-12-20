# Staging execution runbook — 20261215000000 credit-RPC and privilege hardening

Status: **procedure only, not executed.** Staging is `mhodwvypfbxafamkrgsk`.
Gated steps; do not skip. Requires explicit approval before each apply.

## Preconditions

- [ ] Forward migration reviewed:
      `supabase/migrations/20261215000000_credit_rpc_and_privilege_hardening.sql`.
- [ ] Rollback reviewed:
      `supabase/migrations_rollback/20261215000000_credit_rpc_and_privilege_hardening_rollback.sql`.
- [ ] `node scripts/privilege-hardening-generate-migration.mjs --check` passes.
- [ ] `node --test tests/credit-rpc-privilege-hardening.test.mjs` passes.
- [ ] Disposable PG17 replay workflow green on the PR
      (`.github/workflows/migrations-pg17-disposable-replay.yml`).
- [ ] Staging actual state captured (see §1) and compared to the manifest.
- [ ] Staging current schema backed up / restorable (Supabase dashboard snapshot
      or `pg_dump --schema-only`).
- [ ] Pre-apply function ACL and relation ACL/reloptions snapshots saved to an
      operator-controlled location (see §1) for exact before/after comparison.
- [ ] Change window agreed; rollback owner named.

> **Acceptance SQL writes synthetic data.** `migrations-phase02-privilege-hardening-acceptance.sql`
> inserts two synthetic `auth.users` rows and persists a credit account and
> ledger row through `grant_tool_credits`. It is **never** run directly against
> staging. Every use below wraps it in `BEGIN; … ROLLBACK;`, followed by the
> post-test check that nothing persisted.

## 1. Pre-apply evidence capture (read-only)

```sql
-- migrations history
select version, name from supabase_migrations.schema_migrations order by 1;
-- current anon function reach
select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.prokind='f'
   and has_function_privilege('anon',p.oid,'EXECUTE')
   and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e');
-- current anon relation reach
select c.relname, c.relkind from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relkind in ('r','p','v','m')
   and (has_table_privilege('anon',c.oid,'SELECT') or has_table_privilege('anon',c.oid,'INSERT')
        or has_table_privilege('anon',c.oid,'UPDATE') or has_table_privilege('anon',c.oid,'DELETE'));
```

Expected staging baseline (2026-12-20): anon functions = 3 retentions only;
anon relations = 0; the three service-desk views already have
`security_invoker=true`. **Because staging is already largely hardened, most
sections will be no-ops** — the migration is still applied to record the history
row and to guarantee the end state.

Also confirm at preflight that the history has 98 rows with max version
`20261214000000`, that `20261215000000` is absent, that the private capture
table does not exist, and that the synthetic acceptance users are absent:

```sql
select count(*) as history_rows, max(version) as max_version,
       count(*) filter (where version = '20261215000000') as hardening_rows
  from supabase_migrations.schema_migrations;
select to_regclass('supabase_migrations.privilege_hardening_acl_20261215000000') as capture_table;
select count(*) as synthetic_users from auth.users
 where id in ('33333333-3333-3333-3333-333333333333',
              '11111111-1111-1111-1111-111111111111');
```

Capture grants per `docs/CREDIT_RPC_PRIVILEGE_HARDENING_ROLLBACK.md` §2, and keep
the two snapshots in an operator-controlled, non-committed location. **These
snapshots are the authoritative before-state for the rollback comparison in
§5.**

```bash
# Read-only. Write to a private directory, never commit.
psql "$STAGING_DB_URL" -X -c "\copy (select p.oid::regprocedure::text as sig, coalesce(p.proacl::text,'') as acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' order by 1) to 'fn_acl_before.csv' csv"
psql "$STAGING_DB_URL" -X -c "\copy (select c.oid::regclass::text as rel, coalesce(c.relacl::text,'') as acl, coalesce(array_to_string(c.reloptions,','),'') as reloptions from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p','v','m') order by 1) to 'rel_acl_before.csv' csv"
```

## 2. Apply (single transaction)

```bash
psql "$STAGING_DB_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261215000000_credit_rpc_and_privilege_hardening.sql
```

The file wraps everything in one `BEGIN`/`COMMIT`, records the pre-change ACLs
and view reloptions for every object it touches in the private capture table
`supabase_migrations.privilege_hardening_acl_20261215000000`, and records the
history row.

## 3. Post-apply verification

Run `docs/sql/eternyx/migrations-phase02-privilege-hardening-acceptance.sql`
against staging **inside an explicit transaction that is rolled back**. The file
is not read-only: it inserts two synthetic `auth.users` rows
(`33333333-3333-3333-3333-333333333333`, `11111111-1111-1111-1111-111111111111`)
and calls `grant_tool_credits` for the actor, which writes a `credit_accounts`
row and a `credit_ledger` row with idempotency key `weekly-grant` / source
`seed`. Do **not** run it with `-f` alone and do **not** use
`psql --single-transaction` (that would commit the synthetic rows).

```bash
psql "$STAGING_DB_URL" -X -v ON_ERROR_STOP=1 <<SQL
BEGIN;
\i docs/sql/eternyx/migrations-phase02-privilege-hardening-acceptance.sql
ROLLBACK;
SQL
```

`ON_ERROR_STOP` is set in the file; if any `ASSERT` fails, psql exits non-zero
and the open transaction is rolled back on disconnect. A committed result would
require `COMMIT` or an explicit commit flag, which this wrapper never issues.

Immediately after the wrapper, prove nothing persisted:

```sql
select count(*) as synthetic_users from auth.users
 where id in ('33333333-3333-3333-3333-333333333333',
              '11111111-1111-1111-1111-111111111111');
select count(*) as synthetic_ledger from public.credit_ledger
 where user_id = '11111111-1111-1111-1111-111111111111'
   and idempotency_key = 'weekly-grant';
select count(*) as synthetic_accounts from public.credit_accounts
 where user_id = '11111111-1111-1111-1111-111111111111';
```

All three must be `0`. If any is non-zero, stop: the wrapper was not used
correctly or an earlier run committed, and the synthetic rows must be removed
by a separately approved operator before continuing.

The file asserts, by name:

- all four credit RPCs: SECURITY DEFINER, empty `search_path`,
  `NOT anon`, `NOT authenticated`, `has service_role`, no `PUBLIC` grant;
- negative: `authenticated` and `anon` are denied execution; cross-account
  attempts raise `insufficient_privilege`;
- positive: `SET ROLE service_role` can `grant` + `snapshot`;
- no anonymous EXECUTE remains on any public application routine;
- the three retentions still exist and behave safely;
- no anonymous table privileges remain;
- the three service-desk views: anon denied, authenticated retained,
  service_role retained, no PUBLIC grant, `security_invoker=true`;
- RLS still isolates accounts on `profiles` and `service_customer_amendment_queue`.

Acceptance passes only if every `ASSERT` holds (`ON_ERROR_STOP` is set in the
file; the wrapper also sets it).

## 4. Idempotency check

Re-apply the forward migration and re-run the **same wrapped acceptance** from
§3 (with its post-test check). Re-applying must succeed unchanged (guarded
`to_regprocedure`/`to_regclass`), the capture table row count must not change
(`ON CONFLICT DO NOTHING`), and the history row must remain a single row.

## 5. Rollback rehearsal (staging)

Only in a dedicated rehearsal window, and only after confirming the capture
table and history row exist. **Rollback restores the exact captured pre-apply
state — on staging that state is the already-hardened baseline**, so no
anonymous grants reappear. Do not expect or assert anon access on staging; the
production-shaped expectations (anon restored, `security_invoker` cleared) do
not apply here.

**Preconditions — stop if any is false:**

```sql
select to_regclass('supabase_migrations.privilege_hardening_acl_20261215000000') is not null as capture_exists,
       (select count(*) from supabase_migrations.schema_migrations
         where version = '20261215000000') as history_rows;
```

Both must be true/1. The rollback's capture-absent fallback does `GRANT ALL` to
`anon`; **executing that fallback on staging is prohibited**. If the capture
table is missing, do not run the rollback; escalate instead.

1. Save the capture table contents and snapshot the current ACLs (read-only):

```bash
psql "$STAGING_DB_URL" -X -v ON_ERROR_STOP=1 -c "\copy (select obj_kind,obj_key,coalesce(acl::text,'') as acl,coalesce(array_to_string(reloptions,','),'') as reloptions from supabase_migrations.privilege_hardening_acl_20261215000000 order by 1,2) to 'capture_before_rollback.csv' csv"
```

2. Apply the rollback file. Its internal verification block raises an exception
   if any restored ACL or `security_invoker` value differs from the capture, so
   a mismatch cannot commit.

```bash
psql "$STAGING_DB_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/migrations_rollback/20261215000000_credit_rpc_and_privilege_hardening_rollback.sql
```

3. Verify the restore against the §1 snapshots (exact equality, not a
   production-shaped expectation):

```bash
psql "$STAGING_DB_URL" -X -c "\copy (select p.oid::regprocedure::text as sig, coalesce(p.proacl::text,'') as acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' order by 1) to 'fn_acl_after_rollback.csv' csv"
psql "$STAGING_DB_URL" -X -c "\copy (select c.oid::regclass::text as rel, coalesce(c.relacl::text,'') as acl, coalesce(array_to_string(c.reloptions,','),'') as reloptions from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p','v','m') order by 1) to 'rel_acl_after_rollback.csv' csv"
diff -u fn_acl_before.csv fn_acl_after_rollback.csv
diff -u rel_acl_before.csv rel_acl_after_rollback.csv
```

Both `diff`s must be empty. Also assert the expected hardened staging baseline
after rollback:

```sql
select (select count(*) from supabase_migrations.schema_migrations
         where version = '20261215000000') as history_rows,
       to_regclass('supabase_migrations.privilege_hardening_acl_20261215000000') as capture_table,
       has_function_privilege('anon','public.grant_tool_credits(uuid,integer,text,text)','EXECUTE') as anon_credit_rpc,
       has_table_privilege('anon','public.service_request_journal','SELECT') as anon_view_select,
       (select coalesce(array_to_string(reloptions,','),'')
          from pg_class where oid = 'public.service_request_journal'::regclass) as view_reloptions;
```

Expected: `history_rows = 0`, `capture_table IS NULL`, `anon_credit_rpc = false`,
`anon_view_select = false`, and `view_reloptions` still contains
`security_invoker=true` (matching the captured staging pre-state).

4. Re-apply the forward migration and re-run the wrapped acceptance from §3.

## 6. Rollback (if the apply is defective)

See `docs/CREDIT_RPC_PRIVILEGE_HARDENING_ROLLBACK.md`. **Requires the capture
table and the `20261215000000` history row**; never trigger the capture-absent
fallback on staging. On staging the rollback restores the already-hardened
captured state, so it does not re-introduce anonymous grants — but it removes
the hardening history row and capture table, so re-apply the corrected forward
migration immediately.

## 7. Acceptance criteria to promote to production

- [ ] Acceptance SQL green on staging (run only via the `BEGIN`/`ROLLBACK`
      wrapper in §3, with the post-test counts all `0`).
- [ ] Idempotency green.
- [ ] Rollback rehearsal green, with both snapshot `diff`s empty.
- [ ] No legitimate Edge Function / frontend workflow regressed (credit-snapshot,
      eternyx-ai-chat, security-assistant, grade-test, visitor presence).
- [ ] Staging schema matches the recorded end state.
- [ ] Written sign-off recorded.

## Notes / limitations

- Staging currently lacks `security_logs`; provisioning it is a **separate**
  proposal (`docs/SECURITY_LOGS_PROVISIONING_PROPOSAL.md`).
- Because staging is already hardened, a green staging run is **not** proof that
  production's larger drift (258 anon funcs, 42 relations) applies cleanly. The
  disposable PG17 replay against the production baseline is the real test of the
  production-shaped apply.
- The acceptance SQL writes synthetic users and credits; the disposable PG17
  replay may run it unwrapped only because the container is discarded. On
  staging/production the wrapper (and post-test check) is mandatory.
- On staging, rollback restores the captured already-hardened baseline; it does
  not restore anonymous grants. Only the production-shaped disposable harness
  exercises the "anon restored" path.
