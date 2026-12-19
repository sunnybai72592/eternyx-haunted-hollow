# ETERNYX Universe — Capability Completion Matrix

**Phase 00 baseline · 18 December 2026**
**Baseline commit:** `c6fae6b9` · **This increment:** `f83ebb7d`

This is the single authoritative ledger of capabilities. It is generated from `src/data/toolRegistry.json` and reconciled against source, tests and deployed receipts. It is intentionally conservative: an entry is only raised above **Local Verified** when a deployed receipt exists, and **`releaseVerified` remains `false` for every capability** until that receipt is recorded.

Status scale: Planned → Source Implemented → Local Verified → Disposable Integration Verified → Staging Verified → Production Verified (or Disabled / Retired).

- **Every one of the 32 registry capabilities is currently at most Local Verified.**
- No capability is Staging Verified or Production Verified.
- 0 of 120 founding-target capabilities meet the full Definition of Done (see §5).

Environment for every "Local Verified" row: Node suite (`npm test`) + `npm run build` on this repository; not a deployed origin.

---

## 1. Founding capabilities (registry of record)

| ID | Capability | Pillar | Mode | Access | Readiness | State | Test | Next action | Blocker |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `threat-modeling` | Threat modeling | cybersecurity | Browser | Public | local-foundation | Local Verified | `tests/threat-modeling-utils.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `sql-review` | SQL review | developer-studio | Browser | Public | local-foundation | Local Verified | `tests/database-sql-utils.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `eternyx-ai-chat` | Eternyx AI chat | ai-arsenal | Backend-dependent | Signed-in account | backend-dependent | Source Implemented | `none` | Add auth/streaming/two-account negative test; staging browser acceptance | Production AI gateway/provider approval |
| `device-scratchpad` | Device scratchpad | workspace | Browser | Shared browser storage | local-foundation | Local Verified | `tests/workspace-notes.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `github-repo-hub` | GitHub repository hub | integrations | External API | Public repository | external-dependent | Local Verified | `tests/github-hub-utils.test.mjs` | Verify live GitHub API rate-limit/error handling on deployed build | Live token/rate-limit policy |
| `clean-list` | Clean a list | automation | Browser | Public | local-foundation | Local Verified | `tests/clean-lines.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `document-search` | Document text search | ai-arsenal | Browser | Signed-in account | local-foundation | Local Verified | `tests/ai-document-intelligence.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `video-storyboard` | Video storyboard planner | ai-arsenal | Browser | Signed-in account | local-foundation | Local Verified | `tests/video-storyboard.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `security-assessment` | Assessment and remediation | cybersecurity | Browser | Public | local-foundation | Local Verified | `tests/security-assessment-workbench.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `incident-playbooks` | Incident response playbooks | cybersecurity | Browser | Public | local-foundation | Local Verified | `tests/incident-response-workbench.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `aws-iam` | AWS IAM policy review | cybersecurity | Browser | Public | local-foundation | Local Verified | `tests/aws-iam-policy-security.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `rls-review` | Row-level security policy review | cybersecurity | Browser | Public | local-foundation | Local Verified | `tests/rls-security-utils.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `api-security` | API security intelligence | cybersecurity | Browser | Public | local-foundation | Local Verified | `tests/api-security-intelligence.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `json-format` | JSON formatter | developer-studio | Browser | Public | local-foundation | Local Verified | `tests/developer-studio-utils.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `utf8-base64` | UTF-8 Base64 encoder/decoder | developer-studio | Browser | Public | local-foundation | Local Verified | `tests/developer-studio-utils.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `uri-encoding` | URL encoder/decoder | developer-studio | Browser | Public | local-foundation | Local Verified | `tests/developer-studio-utils.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `uuid-generation` | UUID generator | developer-studio | Browser | Public | local-foundation | Local Verified | `tests/developer-studio-utils.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `jwt-inspection` | JWT payload inspector | developer-studio | Browser | Public | local-foundation | Local Verified | `tests/developer-studio-utils.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `advanced-developer` | Advanced developer utilities | developer-studio | Browser | Public | local-foundation | Local Verified | `tests/developer-studio-advanced-utils.test.mjs` | Deployed browser acceptance + registry releaseVerified flip | Staging deploy + evidence |
| `ai-writing-drafts` | AI Writing request drafts | ai-arsenal | Browser | Signed-in account | preview-only | Local Verified | `tests/ai-writing-studio.test.mjs` | Keep labelled preview; wire approved provider before claiming live output | Approved provider contract + budget |
| `ai-audio-preview` | AI Audio inspection and previews | ai-arsenal | Browser | Signed-in account | preview-only | Local Verified | `tests/ai-audio-studio.test.mjs` | Keep labelled preview; wire approved provider before claiming live output | Approved provider contract + budget |
| `ai-code-drafts` | AI Coding request drafts | ai-arsenal | Browser | Signed-in account | preview-only | Local Verified | `tests/ai-coding-studio.test.mjs` | Keep labelled preview; wire approved provider before claiming live output | Approved provider contract + budget |
| `ai-research-notes` | AI Research evidence notebook | ai-arsenal | Browser | Signed-in account | preview-only | Local Verified | `tests/ai-research-studio.test.mjs` | Keep labelled preview; wire approved provider before claiming live output | Approved provider contract + budget |
| `ai-agent-plans` | AI Agents manual planner | ai-arsenal | Browser | Signed-in account | preview-only | Local Verified | `tests/ai-agents-studio.test.mjs` | Keep labelled preview; wire approved provider before claiming live output | Approved provider contract + budget |
| `ai-image-workspace` | AI Image job workspace | ai-arsenal | Backend-dependent | Signed-in account | backend-dependent | Local Verified | `tests/ai-image-studio-console.test.mjs` | Staging acceptance with signed-in account + billing/credit reconciliation | Staging backend separation (Phase 01) |
| `ai-video-workspace` | AI Video job workspace | ai-arsenal | Backend-dependent | Signed-in account | backend-dependent | Local Verified | `tests/ai-video-studio-console.test.mjs` | Staging acceptance with signed-in account + billing/credit reconciliation | Staging backend separation (Phase 01) |
| `github-collaboration` | GitHub collaboration explorer | integrations | External API | Public repository | external-dependent | Local Verified | `tests/github-collaboration-utils.test.mjs` | Verify live GitHub API rate-limit/error handling on deployed build | Live token/rate-limit policy |
| `github-change` | GitHub changes inspector | integrations | External API | Public repository | external-dependent | Local Verified | `tests/github-change-utils.test.mjs` | Verify live GitHub API rate-limit/error handling on deployed build | Live token/rate-limit policy |
| `github-releases` | GitHub release intelligence | integrations | External API | Public repository | external-dependent | Local Verified | `tests/github-release-utils.test.mjs` | Verify live GitHub API rate-limit/error handling on deployed build | Live token/rate-limit policy |
| `github-actions` | GitHub Actions inspector | automation | External API | Public repository | external-dependent | Local Verified | `tests/github-actions-utils.test.mjs` | Verify live GitHub API rate-limit/error handling on deployed build | Live token/rate-limit policy |
| `account-workspace` | Account center | workspace | Backend-dependent | Signed-in account | backend-dependent | Source Implemented | `none` | Add local test coverage; verify sign-in session isolation on staging | Staging backend separation (Phase 01) |
| `bug-reports` | My bug reports | workspace | Backend-dependent | Signed-in account | backend-dependent | Source Implemented | `none` | Add local test coverage; verify per-user RLS on staging | Staging backend separation (Phase 01) |

**Rollback/disable for all browser capabilities:** they are client-only and cannot affect server state; removing their route or hiding their card is a safe disable. Backend-dependent capabilities are gated by their Edge Function and can be disabled server-side by returning 503 without data loss.

---

## 2. Platform & release capabilities (Phase 01)

| ID | Capability | State | Evidence | Next action | Blocker |
| --- | --- | --- | --- | --- | --- |
| `PLT-REL-VERIFY` | Deployed release verifier | Local Verified | `scripts/verify-deployed-release.mjs` + `tests/deployed-release-verifier.test.mjs` (6 tests) | Run against both origins in CI on every deploy | — |
| `PLT-DEPLOY-PROVENANCE` | `release-info.json` provenance | Source Implemented | `dist/release-info.json` schema 1 | Pin expected SHA per environment in release gate | Build command separation |
| `PLT-ENV-SEPARATION` | Prod worker uses prod backend | **Verified (deployed prod ref)** / push pipeline still reverts | Manual `wrangler deploy --config wrangler.preview.jsonc` (runs `build:production`) deployed version `4d1d4333…` (sha `d1f9c8f7`) on 2026-12-19; live prod `connect-src https://wcncuarekaofmfurbtbh.supabase.co` (+`wss`), no staging ref, `verify-deployed-release.mjs --supabase-ref wcncuarekaofmfurbtbh --sha d1f9c8f7…` exit 0. **Confirmed recurrence:** the platform push pipeline rebuilt prod from `build:staging` after a normal push (release-info/headers flipped to `mhodwvypfbxafamkrgsk`), needing this repeat manual deploy. Staging worker unaffected. Gated staging-ref chunks cannot egress under the prod CSP. | Owner must change the push-pipeline build command for `eternyx-haunted-hollow` to `npm run build:production` (or disable auto prod deploy and gate on manual `build:production`); otherwise every push reverts prod. Rollback: `wrangler rollback` (prior `6c6d9d9a…`, `8d841cd5…`) | Platform push-pipeline build command (owner) |
| `PLT-MIGRATIONS` | Migration rehearsal + application | **Disposable Integration Verified** (dynamic PG17) / not applied to staging or prod | GitHub Actions run `50520931370` (sha `893a906a`, conclusion success): real PostgreSQL 17 + pgvector container, `--network none`; bootstrap → production baseline → credit-ledger RPC → retire-disable-RLS → full acceptance → idempotent re-apply + re-acceptance → rollback DROP. Both acceptance passes printed "All disposable PostgreSQL 17 acceptance checks passed." Static contract rehearsal still green (`tests/migration-static-rehearsal.test.mjs`, + `tests/migration-baseline-normalize.test.mjs`). | Apply to staging first, then prod, under separate owner approval; never `supabase db push` | **Owner approval for staging/prod apply** |
| `PLT-SSRF` | Shared SSRF guard across scanners | Local Verified | `_shared/web-scan-safety.mjs` now used by all five scanners: `web-scanner` + `port-scanner` (IP/lookup guard) and `ssl-analyzer`, `dns-analyzer`, `subdomain-discovery` via new `normalizeScanHostname` (rejects IP literals, single-label, reserved suffixes, embedded creds/URLs before any provider lookup). `tests/web-scanner-safety.test.mjs` (+1 hostname case) and the ssl/dns/subdomain source-contract tests assert adoption. | Optional: two-account denial + live provider-error QA on staging | — |
| `PLT-EVENT-INGEST` | Trusted security event ingestion | Source Implemented | `security-event-ingest` Edge Function | Deploy after auth review | Deploy approval |
| `PLT-ADMIN-GUARD` | Eight admin routes guarded | Local Verified | `tests/admin-routes-guarded.test.mjs` (2 tests): all 8 routes RequireAuth→AdminGuard, DB `is_admin` check, fails closed | Two-account denial on staging | Staging |
| `PLT-DISABLE-RLS` | disable-RLS path retired | Source Implemented | returns 410 `ENDPOINT_RETIRED` | Confirm deployed behaviour | Deploy approval |

---

## 3. Expansion capabilities

### 3.1 Education (`EDU-*`)

| ID | Capability | State | Next action | Blocker |
| --- | --- | --- | --- | --- |
| `EDU-LEARNER` | Learner journey / courses / history | Source Implemented | Staging browser acceptance | Production-shaped schema gate |
| `EDU-CBT` | CBT attempt / submit / grading | Source Implemented | Rehearse schema/ACL; simultaneous-finalization test | **CBT gate blocked** |
| `EDU-QUESTION-BANK` | Question bank + quality review | Source Implemented | Instructor/admin isolation test | Staging |
| `EDU-ANALYTICS` | Course analytics | Source Implemented | Staging acceptance | Staging |
| `EDU-C5-UI` | Education hub C5 UI | Local Verified (PR #1072) | Merge after Phase 07 review | PR review |

### 3.2 Services (`SVC-*`)

| ID | Capability | State | Next action | Blocker |
| --- | --- | --- | --- | --- |
| `SVC-CATALOG` | Service catalog + request | Source Implemented | Authenticated lifecycle on staging | Staging |
| `SVC-QUOTE` | Quotations / revisions / approvals | Source Implemented | Admin action acceptance | Staging |
| `SVC-DELIVERY` | Private delivery + invoices | Source Implemented | Private-object isolation test | Staging + provider |
| `SVC-COMMERCE` | Approved payment/fulfilment | Planned | Legal + merchant decision | Owner/legal |

### 3.3 Octad (`OCT-*`)

| ID | Capability | State | Next action | Blocker |
| --- | --- | --- | --- | --- |
| `OCT-NEXUS` | NEXUS sandbox | Source Implemented | Contract test + artifact lineage | — |
| `OCT-COSMOS` | COSMOS canvas phases 1–6 | Source Implemented | Durable draft retention + export/restore | — |
| `OCT-MNEMOS` | MNEMOS memory | Local Verified (PR #1065) | Merge; consent + deletion tests | PR review |
| `OCT-AXIOM` | AXIOM replay | Source Implemented | Deterministic replay test | — |
| `OCT-NOMOS` | NOMOS rules | Source Implemented | Conflict/simulation tests | — |
| `OCT-REGNUM` | REGNUM governed roles | Source Implemented | Grant/budget/audit tests | — |
| `OCT-APEIRON` | APEIRON scenarios | Source Implemented | Fork/merge isolation tests | — |
| `OCT-GENESIS` | GENESIS evolve | Source Implemented | Rollback/review tests | — |
| `OCT-JOURNEY` | One end-to-end Octad journey | Planned | Wire Nexus→…→Genesis with lineage | Depends on above |

Octad rollback/disable: engines are local-only; removing engine registration from `src/core/octad/index.ts` disables it without touching server data.

---

## 4. Evidence log

| Date | Item | Receipt |
| --- | --- | --- |
| 2026-12-18 | Staging release verification | exit 0 · 7 routes 200 HTML · SHA matches · headers clean · backend `mhodwvypfbxafamkrgsk` |
| 2026-12-18 | Production release verification | **exit 1** · 2 CSP failures: expected `wcncuarekaofmfurbtbh`, found `mhodwvypfbxafamkrgsk` |
| 2026-12-18 | Local suite | 5,378 subtests · 5,358 pass · 20 skipped · 0 fail across 676 test files (after Phase 01 slices) |
| 2026-12-18 | Lint | 0 errors · 383 warnings |
| 2026-12-18 | Build | pass · ~28 s · `NODE_OPTIONS=--max-old-space-size=2048` (sandbox OOM otherwise) |
| 2026-12-18 | Production guard live receipt | `npm run build:production` refuses without prod env; prod origin still serves staging CSP (needs owner deploy) |
| 2026-12-18 | Migration static rehearsal | contracts pass; dynamic PG17 replay blocked (no server/Docker in sandbox) |

---

## 5. Definition of Done gate

A capability is **Production Verified** only when it satisfies all of the following, and the registry is flipped with the evidence SHA/run link:

1. Real user action completes with validated input and accurate output.
2. Permissions are enforced and denial-by-default is proven with two real accounts.
3. Known costs are enforced (or the capability is provably free/local).
4. Error / empty / timeout / retry / cancel / mobile states are handled.
5. Reproducibility/provenance is recorded.
6. Unit + integration + real-browser tests pass; deployed acceptance passes on the target environment.
7. Operator ownership, limits and rollback/disable plan are documented.

Until then the registry badge must say "Deployed check pending" (current state for all 32).
