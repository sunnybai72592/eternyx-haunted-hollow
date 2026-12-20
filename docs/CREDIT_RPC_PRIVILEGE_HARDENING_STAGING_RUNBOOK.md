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
- [ ] Change window agreed; rollback owner named.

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

Capture grants per `docs/CREDIT_RPC_PRIVILEGE_HARDENING_ROLLBACK.md` §2.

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
against staging. It asserts, by name:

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

Acceptance passes only if every `ASSERT` holds (the file uses
`ON_ERROR_STOP`).

## 4. Idempotency check

Re-apply the forward migration and re-run acceptance. It must succeed unchanged
(guarded `to_regprocedure`/`to_regclass`).

## 5. Rollback rehearsal (staging)

Only in a dedicated rehearsal window:

1. Apply the rollback file.
2. Assert: anon EXECUTE restored on the credit RPCs; anon SELECT restored on the
   three views; `security_invoker` restored to its captured value; migration row
   deleted; capture table dropped.
3. Re-apply the forward migration; re-run acceptance.

## 6. Rollback (if the apply is defective)

See `docs/CREDIT_RPC_PRIVILEGE_HARDENING_ROLLBACK.md`. Re-introduces P0/P1 on
staging temporarily; re-apply the fix immediately.

## 7. Acceptance criteria to promote to production

- [ ] Acceptance SQL green on staging.
- [ ] Idempotency green.
- [ ] Rollback rehearsal green.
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
