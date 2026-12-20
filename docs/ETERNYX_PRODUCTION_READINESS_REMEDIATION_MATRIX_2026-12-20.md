# P0/P1 remediation matrix — ETERNYX production readiness (2026-12-20)

Companion to `docs/ETERNYX_PRODUCTION_READINESS_REASSESSMENT_2026-12-20.md`.
One row per finding. "Prepared" means the repository change and tests exist;
"Applied" means it is live in the environment (none are — this remediation is
**repo-only**).

## P0

| ID | Finding | Evidence | Remediation artefact | Tests | Prod applied? | Status |
|---|---|---|---|---|---|---|
| P0-1 | `anon`/`authenticated`/`PUBLIC` can execute `grant/consume/refund/get_credit_snapshot` (SECURITY DEFINER, arbitrary `p_user_id`, no `auth.uid()`) | live catalog: all four anon=t, authenticated=t; staging all false | Section A of `20261215000000_…_hardening.sql` | acceptance names all 4, negative anon+authenticated, positive service_role; static tests 43–63, 133–146 | **No** | Prepared, pending approval |
| P0-2 | Production/staging migration-history drift; archived hardening never applied to prod | prod 1 row, staging 98 rows, repo 115 archive files | `docs/MIGRATION_HISTORY_RECONCILIATION_PROPOSAL.md`; forward-only migration model | static rehearsal; replay workflow | **No** | Proposal documented |

## P1

| ID | Finding | Evidence | Remediation artefact | Tests | Applied? | Status |
|---|---|---|---|---|---|---|
| P1-a | 180 non-user-facing routines executable by `anon`/`authenticated` | live diff prod vs staging | Section B | manifest + `--check`; test "classified only in Section A" for credit, service-only uniqueness | **No** | Prepared |
| P1-b | 71 remaining public routines executable by `anon` | live count 258 − 184 explicit − 3 retained | Section C (preserves `authenticated`/`service_role`) | test "Section C preserves…" | **No** | Prepared |
| P1-c | 39 tables grant `anon` privileges | live catalog | Section D | test "no accidental broad grants"; acceptance "no anon table privileges" | **No** | Prepared |
| P1-d | 3 service-desk **views** are `anon`-readable **and** run with owner rights (no `security_invoker`) → cross-tenant read + anon read | live: reloptions empty, anon SELECT=t; staging already `security_invoker=true` | Section D (revoke anon) + Section E (`security_invoker=true`) | view tests: discovery, revoke, no materialized, acceptance names all 3 | **No** | Prepared (newly found) |

## P2 (tracked, out of scope)

| ID | Finding | Note |
|---|---|---|
| P2-a | `pg_default_acl` grants full rights to `anon`/`authenticated`/`service_role` on all future `public` objects, both DBs | Root cause of recurring drift. Follow-up default-ACL migration recommended in reconciliation doc §5. |
| P2-b | 14 sequences grant `anon` `USAGE` | Non-sensitive counters; no data read path. Tracked separately. |
| P2-c | `authenticated` holds inherited `MAINTAIN` on `security_logs` | Fold into `docs/SECURITY_LOGS_PROVISIONING_PROPOSAL.md` follow-up. |
| P2-d | `security_logs` absent on staging | Provisioning proposal documented, not applied. |

## Counts summary

| Metric | Before (prod) | After (expected) |
|---|---:|---:|
| anon-executable application functions | 258 | 3 |
| anon-accessible relations | 42 | 0 |
| anon-executable credit RPCs | 4 | 0 |
| owner-rights (RLS-bypassing) service views | 3 | 0 |

## Sequencing

1. PR review + CI (replay, acceptance, rollback rehearsal) green.
2. Staging runbook.
3. History reconciliation sign-off.
4. Production runbook, gated on explicit approval.
5. Follow-ups P2-a/P2-b/P2-c/P2-d as separate reviewed migrations.
