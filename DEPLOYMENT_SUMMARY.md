# Deployment summary

> **This file replaces the September 2025 "TRANSFORMATION COMPLETE / MISSION
> ACCOMPLISHED" summary.** That document described a navigation and styling
> refactor and concluded with "Production Ready: Deployed and ready for users",
> "All buttons and pages working" and "Backend Integrated" while the same
> repository had no working billing, no live AI provider, an unguarded
> administrator surface and no deployment pipeline. The claims were not
> verifiable and contradicted `todo.md`. The real status is recorded in
> `DEPLOYMENT_READY.md`.

**Latest verified state: 2026-12-13.**

## What is verified today

| Check | Command | Result |
| --- | --- | --- |
| Lint | `npm run lint` | 0 errors (241 `no-explicit-any` warnings remain, tracked) |
| Typecheck | `npm run typecheck` | 0 errors |
| Tests | `npm run test` | 3023 pass, 0 fail, 2 skipped |
| Build | `npm run build` | Succeeds (typecheck runs first) |
| Dependency audit | `npm audit --audit-level=critical` | 0 critical |
| Static analysis | CodeQL workflow | Runs on push, pull request and weekly |

## What changed in this hardening pass

* Removed the `disable_rls_vulnerability_scans()` `SECURITY DEFINER` function
  and re-enabled row level security on the scan tables.
* Guarded every `/admin` route with `RequireAuth` + `AdminGuard`.
* Deleted the browser-side entitlement writer, the mock Stripe service and the
  mock security services that reported fabricated verdicts.
* Removed every `VITE_`-prefixed provider key read from the browser bundle.
* Moved the security audit trail to a trusted Edge Function; client inserts to
  `public.security_logs` are revoked.
* Removed the hard-coded `http://localhost:5000` backend base URL.
* Enforced lint, typecheck and the dependency audit in CI, and added CodeQL,
  Dependabot and secret scanning.

## Known limitations, stated plainly

* Paid checkout is disabled. No live merchant account, tax registration or
  acquiring agreement exists.
* AI features work only through the authenticated Edge Functions and fail
  closed when the provider is not configured.
* There is no error-reporting service connected; client errors are logged to
  the browser console only.
* Storage bucket policies live in the live project console, not in a
  migration, so they are not version controlled.
* Several routes are still labelled "Planned" inside the product. That
  labelling is intentional and must not be removed without a verified
  implementation.
