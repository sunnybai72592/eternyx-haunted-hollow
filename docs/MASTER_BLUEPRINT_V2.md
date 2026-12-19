# ETERNYX Universe — Master Blueprint v2

**Phase 00 baseline · 18 December 2026**
**Repository:** `sunnybai72592/eternyx-haunted-hollow` · **Baseline commit:** `c6fae6b9` (verified) → `f83ebb7d` (release verifier added)

This document is the canonical architecture map and capability inventory for the Universe. It reconciles the six founding pillars against what the source, tests and deployed builds actually provide. It deliberately does **not** repeat marketing claims or stale doc counts. Where a number cannot be proven from source or a deployed receipt, it is marked as unproven.

Status vocabulary (used identically in `CAPABILITY_COMPLETION_MATRIX.md`):

| Status | Meaning |
| --- | --- |
| Planned | Designed, no working source |
| Source Implemented | Code exists and builds, tests may be partial |
| Local Verified | Tests + local build pass; not deployed |
| Disposable Integration Verified | Exercised against a disposable local PG17 / synthetic environment |
| Staging Verified | Exercised on the deployed staging worker + staging backend |
| Production Verified | Exercised on the production worker + production backend with provenance |
| Disabled | Intentionally unreachable (returns 410 / feature-flag off) |
| Retired | Removed from product, kept for history |

---

## 1. Baseline facts (reproducible)

| Fact | Value | How verified |
| --- | --- | --- |
| Default branch HEAD | `c6fae6b9` before this increment; `f83ebb7d` after the release verifier lands | `git log` |
| Route declarations in `src/App.tsx` | 120 | `grep -c 'path='` |
| Page files in `src/pages` | 132 | `ls src/pages \| wc -l` |
| Test files (`tests/*.test.mjs`) | 672 | `ls tests/*.test.mjs \| wc -l` |
| Test subtests | 5,367 total · 5,347 pass · 20 skipped · 0 fail | `npm test` |
| Edge Function directories | 47 | `ls supabase/functions` |
| Migrations present | 2 (baseline + credit-ledger RPC) | `ls supabase/migrations` |
| Tool registry entries | 32 | `src/data/toolRegistry.json` |
| Registry entries `releaseVerified:true` | **0** | registry scan |
| Lint | 0 errors · 383 warnings (baseline debt) | `npm run lint` |
| Build | pass · ~30 s · `vite 5.4.21` | `npm run build` |
| Local build artifact SHA | `c6fae6b9…` via `dist/release-info.json` | `dist/release-info.json` |

> The 20 skipped tests are pre-existing documented skips in the suite (browser/worker fixtures that need external prerequisites). They are recorded, not hidden. No test was weakened for this increment.

### Deployed origins

| Worker | Origin | Source SHA served | Backend in CSP | `production_verified` |
| --- | --- | --- | --- | --- |
| staging | `eternyx-staging.naimatullahofficial01.workers.dev` | `d1f9c8f7…` | staging `mhodwvypfbxafamkrgsk` ✅ | `false` |
| production | `eternyx-haunted-hollow.naimatullahofficial01.workers.dev` | `d1f9c8f7…` | prod `wcncuarekaofmfurbtbh` ✅ (manually deployed from `build:production`, version `4d1d4333…`) | `false` |

The production worker must currently be deployed **manually** from `npm run build:production` (`wrangler deploy --config wrangler.preview.jsonc`), after which `verify-deployed-release.mjs` exits 0 with prod-only `connect-src`. This is because the platform's push pipeline runs `build:staging` for **both** workers: it was confirmed live on 2026-12-19 that pushing ordinary commits rebuilt `eternyx-haunted-hollow` from `build:staging` (reverting `connect-src` to the staging ref), requiring a repeat manual production deploy. Until the owner changes the push-pipeline build command for the production worker to `npm run build:production`, every push silently reverts production to the staging backend (see §7).

---

## 2. Architecture map

```
Browser (React 18 + Vite + shadcn/ui)
  ├─ 120 routes (src/App.tsx) → 132 page components
  ├─ Six pillar worlds → shared ToolGroupDirectory / ToolGroupNav
  ├─ Octad SDK (src/core/octad) — strict TS, local-only, IndexedDB Local Vault
  ├─ Browser tools (PDF, video editor, cleaners, encoders, JS/CPU models)
  └─ Supabase JS client (auth, data, realtime, storage)
        │
        ▼
Supabase (project separation is a Phase 01 must-fix)
  ├─ Postgres (2 migrations present; RLS policies across 47 function surfaces)
  ├─ Auth (email/password, OAuth, sessions)
  ├─ Storage (private objects for workspace, evidence, media)
  └─ 47 Edge Functions (Deno)
        ├─ AI: eternyx-ai-chat, security-assistant, process-document, video-generate,
        │      ai-generation-{input-upload-url,input-verify,job-enqueue,job-status,job-cancel}
        ├─ Security scanners: web-scanner, ssl-analyzer, dns-analyzer, port-scanner,
        │      subdomain-discovery, vulnerability-scanner
        ├─ Abuse/quotas: security-event-ingest (undeployed), disable-rls (retired→410)
        ├─ Billing: create-checkout, check-subscription, customer-portal,
        │      polar-{checkout,customer-portal,webhook}, stripe-webhook, credit-snapshot
        ├─ Automation: automation-{control,webhook,scheduler-worker,schedule-control,
        │      github-issues,github-public}
        ├─ Labs/CTF: ctf-range-{access,access-check,assessment,control,worker}, ctf-verified,
        │      auto-submit-tests, grade-test
        ├─ Docker/cloud: docker-{enrollment,heartbeat,control,command-dispatch},
        │      cloud-capacity-rehearsal, delete-account
        └─ Shared: _shared/{user-auth,service-auth,scanner-admission,web-scan-safety}
        │
        ▼
Cloudflare Workers (static SPA hosting + security headers)
  └─ release-info.json (schema 1, source_sha, production_verified)
```

### Execution modes (as registered)

| Mode | Count | Meaning |
| --- | --- | --- |
| Browser | 22 | Runs entirely client-side; no server trust boundary |
| Backend-dependent | 5 | Requires a signed-in Supabase session / Edge Function |
| External API | 5 | Calls GitHub or another third party from the client or an Edge Function |

### Readiness (as registered)

| Readiness | Count |
| --- | --- |
| local-foundation | 17 |
| backend-dependent | 5 |
| external-dependent | 5 |
| preview-only | 5 |

---

## 3. Founding pillar reconciliation (120 target)

The founding target is **120 independently qualifying capabilities** across six pillars — not 120 routes and not 120 cards. Target split: **25 cybersecurity · 25 developer · 24 AI · 16 workspace · 16 cloud · 14 automation**.

The registry currently tracks **32** representative capabilities. Everything else on the roadmap is either (a) a route with source but no acceptance evidence, or (b) a planned capability with no independent acceptance. The table below reports only what can be evidenced.

| Pillar | Target | Registry entries | Local Verified | Staging Verified | Prod Verified | Honest position |
| --- | --- | --- | --- | --- | --- | --- |
| Cybersecurity | 25 | 6 | 6 | 0 | 0 | Many routes + scanners exist; SSRF guard uneven; no capability has deployed acceptance |
| Developer Studio | 25 | 7 | 7 | 0 | 0 | Strong local utilities; hosted Project Lab / Docker control gated |
| AI Arsenal | 24 | 10 | 9 | 0 | 0 | Local document/RAG/research real; 5 studio entries are preview-only; `eternyx-ai-chat` backend path unproven end-to-end |
| Workspace | 16 | 3 | 1 | 0 | 0 | Browser scratchpad only; account workspace bug reports backend-dependent |
| Cloud & Integrations | 16 | 4 | 4 | 0 | 0 | GitHub read flows exist; Docker local control; no approved cloud write path |
| Automation | 14 | 2 | 2 | 0 | 0 | Clean-list local real; workflow engine Edge Functions undeployed |
| **Founding total** | **120** | **32** | **29** | **0** | **0** | — |

"Local Verified" here means the registered test file exists and the full local suite passes. It is **not** deployed acceptance and not the Definition of Done.

**Video Studio accounting:** the four original Video capabilities (text-to-video, image-to-video, edit/remix, presenter/avatar) are counted **inside the AI Arsenal 24**, not as a seventh pillar. The local CPU editor and the hosted `video-generate` path are the same capability family.

> Conclusion: **0 of 120** founding capabilities meet the Definition of Done today. This is not a regression — it is the first honest count. Prior docs implied completion; they were measuring routes and merged PRs, not accepted capabilities.

---

## 4. Expansion inventories (separate gates)

### 4.1 Education

- **Routes:** `/education`, `/education/practice`, `/education/study-paths`, `/education/document-tools`, `/education/courses`, `/education/courses/analytics`, `/education/history`, `/education/question-bank`, `/test/:testId`, `/test-results/:attemptId`, plus `/admin/education` and `/admin/education/courses`.
- **Edge Functions:** `grade-test`, `auto-submit-tests`.
- **State:** Source Implemented / Local Verified in parts. **CBT gate is blocked** by a real production-shaped schema/ACL difference; applying an empty staging schema to existing production is forbidden (Phase 07).
- **PR #1072** (Education C5 UI) is open, green and clean; salvage candidate.

### 4.2 Services

- **Routes:** `/services-hub`, `/services`, `/services/request`, `/services/requests`, `/services/:serviceId`, plus `/admin/service-requests`.
- **State:** Source Implemented; commercial manifest + SQL/types landed via earlier merges (#1073). No paid fulfilment proven.
- **Gate:** real authenticated customer/admin lifecycle on staging + approved payment/fulfilment before any commerce claim (Phase 08).

### 4.3 Octad (exactly eight engines)

`src/core/octad/` ships artifacts/communication/gateway/governance/vault/index under `tsconfig.octad.json` (strict). Engines are frozen as **nexus, cosmos, mnemos, axiom, nomos, regnum, apeiron, genesis**. Artifact envelope ≤256 KB, depth ≤32, nodes ≤20000. Local cooperative isolation only — not hostile-code isolation or cloud auth (Phase 12).

| Engine | Role | State |
| --- | --- | --- |
| NEXUS | Sandbox / declarative simulation | Source Implemented |
| COSMOS | Universe Canvas (phases 1–6 merged) | Source Implemented, local |
| MNEMOS | Constellation memory | PR #1065 open (green, clean) |
| AXIOM | Replay / provenance | Source Implemented |
| NOMOS | Laws Lab / rules | Source Implemented |
| REGNUM | Kingdom / governed roles | Source Implemented |
| APEIRON | Multiverse / counterfactuals | Source Implemented |
| GENESIS | Evolve / bounded optimisation | Source Implemented |

No engine is Staging or Production Verified. One genuine end-to-end Octad journey is not yet demonstrated.

---

## 5. Dependency DAG (execution order)

```
Phase 00 Baseline  ✅ (this document)
   │
   ├─► Phase 01 Platform/Security/Release
   │      ├─ production/staging backend separation  ◄── BLOCKER (owner approval)
   │      ├─ migration rehearsal in disposable PG17
   │      ├─ SSRF guard adoption across scanners
   │      ├─ admin-route guards + two-account denial tests
   │      └─ deploy provenance /release-info.json
   │
   ├─► Phase 02 One account + commercial foundation
   │      └─ shared intelligence contract transport
   │
   ├─► Phases 03–09 pillars (Developer, Cyber, Workspace, Automation, Education, Services, Cloud)
   │      └─ each depends on Phase 01 auth/RLS + Phase 02 identity
   │
   ├─► Phase 10–11 AI Arsenal + AI Video (depends on 01 auth + 02 budget/ledger)
   │
   ├─► Phase 12 Octad (depends on 01 + local SDK; hosted sync later)
   │
   └─► Phase 13 Cross-pillar journeys → 14 Design → 15 Release → 16 R&D
```

Hard prerequisites discovered in Phase 00:

1. **Environment separation** (prod worker must build against prod Supabase).
2. **Migration rehearsal** before any `supabase db push`; two migrations are committed but unapplied.
3. **`security-event-ingest` deployment** for trusted event logging.
4. Owner approval for any production deploy, real payment, or destructive data operation.

---

## 6. Open PR reconciliation

Re-checked 18 Dec 2026: **27 open PRs** (16 Dependabot, 11 authored).

| PR | Scope | Action |
| --- | --- | --- |
| #1072 | Education C5 UI | **Salvage** — green, clean; merge after Phase 07 schema gate review |
| #1065 | Mnemos Phase 01 kernel | **Salvage** — green, clean; lies on Octad critical path |
| #1061 | Developer low-memory startup / SIGKILL evidence | **Review** — resource evidence useful; do not merge until build green |
| #1069 | Developer Studio C2 readability | **Fix or close** — dirty + build failure |
| #1059 | AI Video V48 | **Quarantine** — no independent quality evidence; do not merge as production claim |
| #1028 | Release-audit bundle | **Decompose** — build + GitGuardian failures; too broad to merge whole |
| #847, #676, #494, #346, #317 | Older video/labs/header work | **Evaluate individually**; close only after proving equivalent main coverage |
| #1077–#1092 | Dependabot (16) | **Batch by risk**; each dep bump must keep `bun.lockb` in sync (Workers build uses `bun install --frozen-lockfile`) |

Rule: no Dependabot merge without a green Workers Builds run, because the frozen `bun.lockb` is the historical cause of red deploys.

---

## 7. Phase 00 findings / risks (prioritised)

1. **RESOLVED (P0) — Production environment separation is now permanent.** The root cause was Cloudflare Workers Builds (GitHub App), not the repo. The `eternyx-haunted-hollow` production build worker had staging everything: `build_command: npm run build:staging`, `deploy_command: … --config wrangler.staging.jsonc --name eternyx-haunted-hollow`, and staging `VITE_SUPABASE_*`. Corrected via the Cloudflare API to `build:production`, `wrangler.preview.jsonc`, and the production Supabase env. Verified end-to-end: a normal push (`8e5643d5`) built (build `7ba07b42…`, success) and deployed through the pipeline with **no manual deploy**; live prod `connect-src` is prod-only and `release-environment-gate --environment production --sha 8e5643d5…` exits 0. Staging build worker remains `build:staging` + staging refs. A new `scripts/release-environment-gate.mjs` fails closed if either origin ever serves the wrong backend or commit. Rollback: `wrangler rollback`.
2. **RESOLVED (P0) — Both pending migrations applied and verified on staging.** `20261214000000_my_credit_ledger_rpc.sql` is **staging verified** (SECURITY DEFINER, `search_path=""`, anon denied, two-account isolation `a_visible=1, b_leak=0`, recorded in migration history). `20261124191500_retire_disable_rls…sql` was guarded so every `security_logs` statement is a `to_regclass('public.security_logs')` no-op where the table is absent; rehearsed on a real Postgres engine (staging-shape no-op + prod-shape hardening, both idempotent) and applied to staging in one transaction (recorded as `20261124191500`). Live staging verification: `security_logs` remains absent (no-op), `vulnerability_scans` RLS enabled+forced, anon SELECT denied. The disposable PG17 workflow additionally asserts the staging-shape no-op on the next replay run. Production apply of either migration still needs separate approval; never `supabase db push`.
3. **P1 — SSRF guard is now uniform.** `_shared/web-scan-safety.mjs` is used by all five scanners (web-scanner, port-scanner via IP/lookup guards; ssl-analyzer, dns-analyzer, subdomain-discovery via `normalizeScanHostname`). Hostname/IP/reserved-name rejection happens before any provider lookup.
4. **BLOCKED (P1) — `security-event-ingest` cannot be functionally deployed to staging yet**, because it inserts into `public.security_logs` (and references the `public.log_severity` enum), neither of which staging has. Read-only preflight confirmed both are absent. The migration-guard work removed the schema blocker for the *migration*; provisioning `security_logs` on staging from the exact baseline DDL is a separate, additive step awaiting owner approval. Source boundary review is complete.
5. **P1 — Fake / legacy / decorative surfaces remain:** `PerformanceOptimization`, `DashboardGodMode`, `BackendDevelopment`, DevSecOps toasts, Zero-Day/Threat-Map simulations. These must be disabled or relabelled, not counted.
6. **P2 — `releaseVerified` is 0 across the registry**, and every entry still says "Deployed check pending".
7. **P2 — 383 lint warnings** (mostly `no-explicit-any` in edge functions). Baseline debt; do not let it grow.

---

## 8. What this increment changed

- Added `scripts/verify-deployed-release.mjs` — read-only deployed-release verifier (routes, `release-info.json`, security headers, expected Supabase ref).
- Added `tests/deployed-release-verifier.test.mjs` — 6 tests.
- Published this blueprint and `docs/CAPABILITY_COMPLETION_MATRIX.md`.

Not changed: any deploy config, any migration, any database, any pricing, any production resource. Those require owner approval.
