# Production execution runbook — 20261215000000 credit-RPC and privilege hardening

Status: **procedure only, NOT executed.** Production is `wcncuarekaofmfurbtbh`.
This is the highest-risk change in the remediation: production currently exposes
**258** anonymous application routines and **42** anonymous-accessible relations,
including four money/credit RPCs. Every step is gated. Do not run any apply step
without explicit, recorded approval.

## 0. Hard gate — do not proceed unless ALL are true

- [ ] Staging runbook completed green
      (`docs/CREDIT_RPC_PRIVILEGE_HARDENING_STAGING_RUNBOOK.md`).
- [ ] Disposable PG17 replay green against the **production baseline**
      (`.github/workflows/migrations-pg17-disposable-replay.yml`), including
      acceptance, idempotency and the rollback rehearsal.
- [ ] The four credit RPCs are proven service-role-only in the replay.
- [ ] All four credit RPCs explicitly covered by negative + positive tests
      (`docs/sql/eternyx/migrations-phase02-privilege-hardening-acceptance.sql`).
- [ ] Migration history reconciled per
      `docs/MIGRATION_HISTORY_RECONCILIATION_PROPOSAL.md` (production stays on the
      single-baseline model; forward-only).
- [ ] Applicant data will be preserved: the migration changes **privileges and one
      view reloption only** — no table/row is created, dropped or rewritten.
- [ ] Verified restorable backup / PITR available for production, and a restore
      has been tested in a non-production context.
- [ ] SQL reviewed by a second engineer; rollback reviewed.
- [ ] Named operator, rollback owner, and change window recorded.
- [ ] **Explicit production approval on record.**

If any box is unchecked, stop. This runbook must not be used to justify skipping a
gate.

## 1. Pre-apply evidence capture (read-only)

Capture and archive (not commit) the current production state:

```sql
-- 1. history
select version, name from supabase_migrations.schema_migrations order by 1;
-- 2. anon function reach (expect 258)
select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.prokind='f'
   and has_function_privilege('anon',p.oid,'EXECUTE')
   and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e');
-- 3. anon relation reach (expect 42: 39 tables + 3 views)
select c.relname, c.relkind from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relkind in ('r','p','v','m')
   and (has_table_privilege('anon',c.oid,'SELECT') or has_table_privilege('anon',c.oid,'INSERT')
        or has_table_privilege('anon',c.oid,'UPDATE') or has_table_privilege('anon',c.oid,'DELETE'));
-- 4. the four credit RPCs (expect anon=t, authenticated=t)
select p.proname, has_function_privilege('anon',p.oid,'EXECUTE') anon,
       has_function_privilege('authenticated',p.oid,'EXECUTE') authn,
       has_function_privilege('service_role',p.oid,'EXECUTE') svc
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public'
   and p.proname in ('grant_tool_credits','consume_tool_credits','refund_tool_credits','get_credit_snapshot');
-- 5. owner-rights views (expect empty reloptions)
select c.relname, c.reloptions from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public'
   and c.relname in ('service_admin_amendment_queue','service_customer_amendment_queue','service_request_journal');
```

Capture per-object grants exactly as in
`docs/CREDIT_RPC_PRIVILEGE_HARDENING_ROLLBACK.md` §2. Keep the function ACL and
relation ACL/reloptions snapshots (`fn_acl_before.csv`, `rel_acl_before.csv`) in
an operator-controlled, non-committed location: they are the authoritative
before-state for the rollback comparison.

Also confirm the synthetic acceptance users are absent (expected `0`), so the
§4 post-test check has a clean baseline:

```sql
select count(*) from auth.users
 where id in ('33333333-3333-3333-3333-333333333333',
              '11111111-1111-1111-1111-111111111111');
```

## 2. Reconcile history before applying

Confirm `20261213130000` is still the only production history row and that
`20261214000000` has not been applied out-of-band. Production applies
`20261214000000` (credit ledger RPC) **first**, then `20261215000000`, each as its
own reviewed transaction with its own history row:

```sql
insert into supabase_migrations.schema_migrations (version, name)
values ('20261214000000','my_credit_ledger_rpc')
on conflict (version) do nothing;
```

(Only after that migration's own reviewed apply and acceptance.)

## 3. Apply `20261215000000` (single transaction)

```bash
psql "$PROD_DB_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261215000000_credit_rpc_and_privilege_hardening.sql
```

One `BEGIN`/`COMMIT`; any error rolls the whole change back. It records its own
history row.

## 4. Post-apply verification

Run `docs/sql/eternyx/migrations-phase02-privilege-hardening-acceptance.sql`
against production **inside an explicit transaction that is rolled back**. The
file is not read-only: it inserts two synthetic `auth.users` rows
(`33333333-3333-3333-3333-333333333333`, `11111111-1111-1111-1111-111111111111`)
and calls `grant_tool_credits`, which writes synthetic credit rows. Never run it
with `-f` alone or with `psql --single-transaction` (that would commit them).

```bash
psql "$PROD_DB_URL" -X -v ON_ERROR_STOP=1 <<SQL
BEGIN;
\i docs/sql/eternyx/migrations-phase02-privilege-hardening-acceptance.sql
ROLLBACK;
SQL
```

Then prove nothing persisted — all three counts must be `0`:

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

The file asserts, by name, the four credit RPCs (negative anon+authenticated,
positive service_role), the three views (anon denied, authenticated retained,
service_role retained, no PUBLIC grant, `security_invoker=true`), the
retentions, no anon table privileges, and RLS isolation. **Do not proceed if any
assertion fails** — go to rollback (§6).

Also spot-check the expected before/after delta:

```sql
-- expect 3 (the retentions), down from 258
select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.prokind='f' and has_function_privilege('anon',p.oid,'EXECUTE')
   and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e');
-- expect 0, down from 42
select count(*) from information_schema.role_table_grants
 where grantee='anon' and table_schema='public';
```

## 5. Functional smoke (trusted callers)

Because every legitimate caller uses a service-role client:

- [ ] `credit-snapshot` Edge Function returns a snapshot for a signed-in test user.
- [ ] `eternyx-ai-chat` / `security-assistant` can `consume` credits (test spend).
- [ ] `grade-test` finalisation still works (trusted service path).
- [ ] `visitor_presence` still increments for a signed-out visitor.
- [ ] A signed-out browser hitting `/rest/v1/rpc/grant_tool_credits` gets `401/403`.
- [ ] `service_customer_amendment_queue` returns only the caller's rows.

## 6. Rollback (if verification fails)

Follow `docs/CREDIT_RPC_PRIVILEGE_HARDENING_ROLLBACK.md`. This restores the
pre-change privileges (re-introducing the P0/P1 exposure) and clears
`security_invoker`. Re-apply a corrected forward migration immediately. Because no
data is touched, a rollback is always data-safe.

## 7. Monitoring after success

- Watch PostgREST `401/403` rates for trusted Edge Functions (should stay at
  baseline; only browser `anon` RPC calls should newly fail).
- Watch credit ledger for unexpected spends (should be unchanged; only
  service-role path writes).
- Re-run the §1 counts after 24h to confirm no regression from default ACLs on any
  object created since apply (tracked as P2 follow-up).

## 8. Explicit non-goals

- Do not change `pg_default_acl` in this change (separate follow-up).
- Do not provision or alter `security_logs` (separate proposal).
- Do not deploy Edge Functions or workers.
- Do not modify accounts, credit balances, or academic records.
- Do not activate schedulers.

## Sign-off

| Role | Name | Date | Decision |
|---|---|---|---|
| Operator | | | |
| Reviewer | | | |
| Rollback owner | | | |
| Approval authority | | | |
