# Migration-history reconciliation proposal

Status: **proposal only.** No history row was written and no migration was
applied. This document records the evidence and the recommended reconciliation of
the three inconsistent migration histories, so a reviewed decision can be made
before any staging/production apply.

## 1. The discrepancy (measured 2026-12-20)

| Source | Entries | Notes |
|---|---:|---|
| Production `supabase_migrations.schema_migrations` | **1** | single baseline `20261213130000` (`baseline_current_prod_schema`) |
| Staging `supabase_migrations.schema_migrations` | **98** | max version `20261214000000`; includes rewritten timestamps and `*_staging` phases that are not repo files |
| Repo `supabase/migrations_archive/` | **115 files** | 11 duplicate version prefixes |
| Repo `supabase/migrations/` (active) | baseline + `20261214000000` + `20261215000000` | only these are read by `supabase db push` |

Object counts differ too: production has **165** ordinary tables; staging has
**131**. Spot-checks historically showed objects that exist in only one database
(e.g. `bug_reports`, `pentest_*` in production only; a referenced
`ai_generation_jobs` in neither — see `docs/MIGRATIONS.md`).

## 2. Why production is a baseline dump, not a replay

Production was provisioned out-of-band and was never built by replaying the
historical files. On 2026-12-13 an audit found the three histories mutually
inconsistent, so recording the 115 archive files as "applied" would have written
history for migrations that never ran on production. Instead production history
was reset to a **single baseline**:

`supabase/migrations/20261213130000_baseline_current_prod_schema.sql` is a
`pg_dump --schema-only` snapshot of the live production schema (tables, RLS,
policies, functions, triggers, grants, comments, custom roles). Replaying it on an
empty Supabase-compatible project reproduces the current production schema. This
is the canonical definition of production.

Corroborating commits: `631e0bee` (baseline reconcile), `a2d4b459` (revoke
audit-table privileges), `27d3070c`, `1d25135d`. `docs/MIGRATIONS.md` documents
the rationale in full.

## 3. Why archived migrations must not be blindly replayed

1. **They never ran on production.** The history proves it; the baseline dump is
   the ground truth. Recording them as applied would be false.
2. **Duplicate version prefixes (11).** Replaying them collides in
   `schema_migrations` and can apply out of order.
3. **They diverge from the real schema.** Some create objects that exist in
   neither database, or redefine objects that production already has in a
   different shape. A blind replay can drop intended objects or resurrect retired
   ones (e.g. the archived `disable_rls_vulnerability_scans` capability).
4. **Some were safety fixes that production still needs** — e.g.
   `20261114010000/020000/030000_*` revoke the credit RPCs from `anon` and secure
   the credit snapshot, but were **never applied to production**. That is exactly
   the P0-1 gap this remediation closes with a fresh, forward-only migration
   instead of replaying history.

## 4. Recommended reconciliation (not executed)

**Production — keep the single-baseline model, go forward only.**

1. Do **not** insert archive versions into production history.
2. Treat `20261213130000` as the sole applied baseline.
3. Apply `20261214000000_my_credit_ledger_rpc.sql` and
   `20261215000000_credit_rpc_and_privilege_hardening.sql` as new, reviewed,
   forward-only migrations, each recorded with a single history row.
4. Optionally add a follow-up default-ACL migration (§5) so future objects do not
   re-inherit the permissive grants.

**Staging — record the truth, then align.**

1. Staging's 98 rows include non-repo `*_staging` phases. Do **not** rewrite them
   to match the repo; instead document them as out-of-band staging-only history.
2. After the production model is validated in the disposable replay, decide
   whether to reset staging to the baseline + forward migrations for parity, or
   keep its history and just apply the two forward migrations. Either way, capture
   staging's actual schema before changing anything.

**Repo — one source of truth.**

1. `supabase/migrations_archive/` stays read-only reference (several tests pin its
   exact blobs). Do not move or edit it.
2. All new migrations go in `supabase/migrations/` with unique prefixes greater
   than `20261213130000`.
3. CI (`migrations-pg17-disposable-replay`) is the arbiter: it replays
   bootstrap → baseline → forward migrations on a network-isolated PG17 and runs
   the acceptance + rollback rehearsal.

## 5. Root cause to fix in a follow-up (P2)

The recurring drift is not the file history — it is **`pg_default_acl`**. In both
databases, objects created by `postgres`/`supabase_admin` in `public` inherit
`anon`/`authenticated`/`service_role` full rights
(`arwdDxtm` relations, `X` functions). Any new table/function is born
anon-accessible. Staging only looks hardened because it carries explicit
`REVOKE`s on top. Recommended follow-up: a forward migration that
`ALTER DEFAULT PRIVILEGES … REVOKE` the anon grants for the relevant owner/schema,
with its own acceptance test. This is **out of scope** for `20261215000000`
(which hardens existing objects only) and is tracked separately.

## 6. Limitation

Production and staging schema state was read from the catalog; it was not
independently re-dumped in this session. The history-row counts and table counts
above were re-queried live on 2026-12-20. A full schema diff between the two
databases was not performed and is recommended before any staging reset decision.
