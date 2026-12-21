# ETERNYX production backlog

> **This file replaces the previous "ETERNYX Platform 3.0 – Transformation
> Todo".** That file checked off every item of a nine-phase plan, including
> "Integrate Stripe payment processing", "Build quantum-resistant encryption
> utilities" and "Deploy to production environment", and then, further down
> the same file, listed "set up Supabase configuration", "implement
> authentication", "add database integration" and "configure the deployment
> pipeline" as still open. It also marked a Base64-based "quantum encryption"
> demo as delivered. A checklist that marks unfinished work as done is worse
> than no checklist, so this one is written from the verified repository state.

Last verified: **2026-12-13** — `npm run verify` green (lint 0 errors,
typecheck 0 errors, 3023 tests passing, build succeeding).

## 1. Completed and verified

- [x] Authentication with email, Google OAuth, password reset and session restore (`src/store/authStore.ts`).
- [x] Route protection for private routes and, since this pass, for every `/admin` route (`RequireAuth` + `AdminGuard`).
- [x] Database-enforced authorization: RLS, `SECURITY DEFINER` role functions, admin assignments in a non-client-readable table, and a role-escalation prevention trigger.
- [x] The `disable_rls_vulnerability_scans()` capability removed and RLS re-enabled on the scan tables.
- [x] Security audit trail written server side only; client inserts revoked.
- [x] Billing plumbing verified end to end in sandbox mode: server-side price allow-listing, raw-body signature verification, idempotent webhook ledger, fail-closed sandbox gates.
- [x] No provider credential in the browser bundle.
- [x] CI enforces lint, typecheck, tests, the build, a dependency audit and a browser smoke test; CodeQL, Dependabot and secret scanning are configured.
- [x] 0 critical dependency advisories.

## 2. Blocking a general-availability launch

### Owner decisions
- [ ] Choose and provision the hosting target, custom domain, TLS, logging and a rollback plan.
- [ ] Apply the migration `supabase/migrations/20261124191500_retire_disable_rls_and_secure_security_logs.sql` to the target database.
- [ ] Deploy the Edge Function `security-event-ingest` and confirm the client audit trail writes succeed.
- [ ] Run two-account isolation acceptance against the deployed database.
- [ ] Run a real-browser pass over every advertised route, desktop and mobile, with the deployed configuration.
- [ ] Connect an error-reporting service to `src/components/ErrorBoundary.tsx` (currently console only).
- [ ] Decide the commercial and legal prerequisites for payments before any checkout is enabled. Until then both checkout flags stay off.

### Engineering
- [ ] Move the Supabase Storage bucket policies into `supabase/migrations/` so that authorization is version controlled rather than console-only.
- [ ] Retire the remaining permissive legacy RLS policies that coexist with the newer restrictive ones (`projects` `USING (true)`, `threat_monitoring_events` readable by every authenticated user).
- [ ] Upgrade `react-router-dom` 6 → 7 to clear the open-redirect advisory (see `docs/SECURITY_DEPENDENCY_EXCEPTIONS.md`).
- [ ] Upgrade `zod` 3 → 4 to clear the memory-exhaustion advisory, as its own reviewed change.
- [ ] Retire the 287 `no-explicit-any` warnings (plus 87 `react-hooks/exhaustive-deps` and 9 `react-refresh` warnings). They are non-blocking by design but should not accumulate.
- [ ] Split the 808 kB main bundle (`manualChunks` or route-level splitting) and set a `chunkSizeWarningLimit`.
- [x] Browser acceptance coverage is a separate Python suite (`tests/browser/*.py`, `tests/ci/*.py`) run by its own runner; `npm test` intentionally stays node-only over `tests/*.test.mjs`. Keep both green in CI.
- [ ] Delete or route the remaining unrouted pages that still contain simulated data (`src/pages/PerformanceOptimization.tsx`, `src/pages/DashboardGodMode.tsx`, `src/pages/BackendDevelopment.tsx` and the other files not referenced by `src/App.tsx`).

## 3. Next sprint

- [ ] Rate limiting for the public contact form insert, which currently has an open insert policy with no limit.
- [ ] Server-side rate limiting for the scanner Edge Functions, per account and per target.
- [ ] Explicit SSRF protection (allowlist of resolvable targets) for the network tools.
- [x] Accessibility (verified in source): the admin activity feed announces partial loads with `role="status"` and a total failure with `role="alert"` (`src/pages/AdminOverview.tsx`, locked by `tests/admin-overview-live-regions.test.mjs`). `src/pages/Education.tsx` already renders an assessment empty state; `src/pages/Profile.tsx` is a settings form with no list that needs one.
- [x] Screen-reader detection no longer treats `window.speechSynthesis` as proof of a screen reader; it keys off user agents that identify one (`src/components/AccessibilityProvider.tsx`, locked by `tests/accessibility-provider-detection.test.mjs`). The browser cannot expose real screen-reader state, so a manual preference still belongs in settings.
- [x] Suspense fallback has a live region: `src/components/RouteTerminal.tsx` renders `<p role="status" className="sr-only">Loading …</p>`, which is what `src/App.tsx` uses as its fallback.
- [ ] Convert the remaining unrouted legacy mock pages, or delete them.

## 4. Rules for this file

- An item is only checked when it has been verified against the running application or the deployed database, not when a component exists.
- Never mark billing, AI generation or external execution as complete while the server-side gate for it is disabled.
- Keep this file consistent with `DEPLOYMENT_READY.md`, `RELEASE_AUDIT_2026-11-19.md` and the status tables in `docs/`.
