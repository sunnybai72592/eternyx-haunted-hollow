# ETERNYX production-readiness reassessment — 2026-12-20

Scope: independent revalidation of the two P0 findings and the P1 privilege
drift from the prior NO-GO assessment, plus a repo-prepared remediation. Read-only
catalog inspection; no production or staging database was modified. This document
supersedes the verdict in the prior assessment; it does **not** declare production
ready.

## Verdict

**NOT READY — BLOCKERS REMAIN.**

The repository remediation, static tests, runbooks and local PostgreSQL 17
replay are complete, but a green GitHub Actions run on the remediated commit has
not been produced (the remediation commit has not been pushed; pushing requires
explicit authorization). The two original P0 blockers are remediated **in the
repository** but **not applied**; until they are applied to production,
production remains NO-GO.

## 1. What was revalidated (independent, 2026-12-20)

| Check | Production | Staging |
|---|---|---|
| Migration history rows | **1** (`20261213130000` baseline) | **98** (max `20261214000000`) |
| Ordinary tables in `public` | **165** | **131** |
| anon-executable application routines | **258** | 3 retentions only |
| anon-accessible relations | **42** (39 tables + 3 owner-rights views) | 0 |
| Credit RPCs executable by anon | **4** | 0 |
| Permissive `pg_default_acl` in `public` | present | present |

Root cause of recurring drift: `pg_default_acl` grants `anon`/`authenticated`/
`service_role` full rights on every future `public` object created by
`postgres`/`supabase_admin`, in both databases. Staging only looks hardened
because it carries explicit `REVOKE`s; production never received them.

## 2. P0 findings — status

### P0-1 — anonymous credit-RPC execution — **remediated in repo, not applied**

The four credit RPCs are `SECURITY DEFINER` owned by `postgres` with empty
`search_path`, accept an arbitrary `p_user_id`, and have no `auth.uid()` check.
Production grants EXECUTE to `anon`, `authenticated` and `PUBLIC`; staging does
not. Every legitimate caller uses a service-role client (`credit-snapshot`,
`entitlements`→`eternyx-ai-chat`/`security-assistant`, `grade-test`), so revoking
`anon`/`authenticated` is behavior-preserving.

Fix: Section A of `20261215000000_credit_rpc_and_privilege_hardening.sql` revokes
`PUBLIC, anon, authenticated` and grants `service_role` only.

Evidence the fix is correct and safe:
- Acceptance names all four RPCs; negative anon+authenticated; positive
  `SET ROLE service_role` grant+snapshot; cross-account denial.
- Static tests assert exactly four credit entries, each appearing once (Section A
  only), never in Section B, never granted to anon/authenticated, no PUBLIC grant.

### P0-2 — migration-history / privilege drift — **documented, not resolved**

`docs/MIGRATION_HISTORY_RECONCILIATION_PROPOSAL.md` records: production is a
single-baseline dump (never replayed from the 115 archive files); replaying them
would write false history, collide on 11 duplicate version prefixes, and can
resurrect retired dangerous objects. Recommendation: keep the single-baseline
forward-only model; apply `20261214000000` then `20261215000000` as reviewed
transactions. Archived credit-revoke migrations
(`20261114010000/020000/030000`) were confirmed **never applied to production** —
which is precisely why P0-1 existed.

## 3. P1 findings — status

All P1 items are covered by `20261215000000` (Sections B–E) and its tests; see the
remediation matrix. Newly discovered this session: three service-desk views are
`anon`-readable **and** run with the owner's rights (no `security_invoker`),
bypassing underlying RLS — fixed by revocation (Section D) and
`security_invoker=true` (Section E), matching staging's existing posture on these
views and their 8 already-secure siblings.

## 4. What was built

| Deliverable | Path |
|---|---|
| Forward migration (5 sections, 300 objects) | `supabase/migrations/20261215000000_credit_rpc_and_privilege_hardening.sql` |
| Rollback | `supabase/migrations_rollback/20261215000000_…_rollback.sql` |
| Generator (`--from-catalog` / `--check`) | `scripts/privilege-hardening-generate-migration.mjs` |
| Manifest | `docs/security/credit-rpc-privilege-hardening.manifest.json` |
| Acceptance (live PG17) | `docs/sql/eternyx/migrations-phase02-privilege-hardening-acceptance.sql` |
| Regression tests (27) | `tests/credit-rpc-privilege-hardening.test.mjs` |
| CI replay wiring | `.github/workflows/migrations-pg17-disposable-replay.yml` |
| CI main gate | `.github/workflows/ci.yml` |
| Design & evidence | `docs/CREDIT_RPC_PRIVILEGE_HARDENING.md` |
| Rollback/recovery | `docs/CREDIT_RPC_PRIVILEGE_HARDENING_ROLLBACK.md` |
| History reconciliation | `docs/MIGRATION_HISTORY_RECONCILIATION_PROPOSAL.md` |
| security_logs proposal | `docs/SECURITY_LOGS_PROVISIONING_PROPOSAL.md` |
| Staging runbook | `docs/CREDIT_RPC_PRIVILEGE_HARDENING_STAGING_RUNBOOK.md` |
| Production runbook | `docs/CREDIT_RPC_PRIVILEGE_HARDENING_PRODUCTION_RUNBOOK.md` |
| Remediation matrix | `docs/ETERNYX_PRODUCTION_READINESS_REMEDIATION_MATRIX_2026-12-20.md` |

## 5. Verification (actual results, this session)

- `privilege-hardening-generate-migration.mjs --check` → `Manifest OK: 4 credit,
  180 service-only, 42 relations, 3 views`.
- `node --test tests/credit-rpc-privilege-hardening.test.mjs` → **27/27 pass**.
- `node scripts/migration-static-rehearsal.mjs --strict` → contracts pass;
  dynamic replay `blocked_no_postgres_server_in_sandbox` (expected — no DB server
  locally).
- `npm test` → **5402 pass, 0 fail, 20 skipped** (5422 tests).
- `npm run lint` → **0 errors** (383 pre-existing warnings).
- `npm run typecheck` → **0 errors**.
- `npm run build` → **succeeded** (27.9s; chunk-size warnings only).
- Both edited workflow YAMLs parse (`js-yaml` load OK).

**Local PostgreSQL 17 replay (disposable cluster, real execution):** bootstrap →
baseline → ledger → retire → hardening → acceptance → idempotent re-apply →
acceptance → phase01 acceptance → rollback → rollback assertions → re-apply →
acceptance all passed. Acceptance reports
`All 20261215000000 hardening acceptance checks passed.` The rollback restored a
full public-schema ACL/reloptions snapshot byte-for-byte (including a
non-default grantee with grant options and a pre-set `security_invoker`), and
the capture-absent fallback path was exercised. A negative control (granting
`anon` EXECUTE on `grant_tool_credits`) makes acceptance fail, confirming the
assertions are genuine.

**GitHub Actions evidence is still required.** The disposable replay workflow has
not run on the remediated commit; this requires pushing, which needs explicit
authorization.

## 6. Evidence production and staging were untouched

- All remote access this session was **read-only** `SELECT` against
  `pg_catalog`/`information_schema` and `BEGIN; … ROLLBACK;` probes under
  `SET LOCAL ROLE`. No `INSERT`/`UPDATE`/`DELETE`/`DDL`/`GRANT`/`REVOKE` was
  issued; every probe transaction was rolled back.
- Production history still shows exactly 1 row; staging 98 (unchanged).
- No `supabase db push`, no migration apply, no Edge Function deploy, no scheduler
  activation.
- No push or merge was performed; all changes remain local.

## 7. Remaining blockers to production

1. Apply cannot happen until the PR is reviewed, the remediated commit is
   pushed, and the GitHub Actions disposable PG17 replay is green on that exact
   commit.
2. Staging must pass the staging runbook (acceptance, idempotency, rollback
   rehearsal).
3. History reconciliation must be signed off.
4. Production apply requires the gated production runbook and **explicit
   approval**.
5. P2 follow-ups (default ACLs, sequences, `security_logs` MAINTAIN/provisioning)
   remain open but do not block the P0 fix.

## 8. Bottom line

The P0-1 credit-RPC exposure and P1 privilege drift are fixed **in the
repository** with strong automated evidence, and staging is ready for an approval
decision. Production is **not** ready until the fix is reviewed, staging-validated,
and applied under the gated runbook with explicit approval. Evidence before
execution; explicit approval before production.
