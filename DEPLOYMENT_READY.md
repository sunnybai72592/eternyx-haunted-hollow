# Deployment status

> **This file replaces the earlier "DEPLOYMENT READY" and "DEPLOYMENT SUMMARY"
> documents.** Those files claimed an unconditional, verified production
> release ("FLAWLESS", "Production Ready", "All buttons and pages working")
> while the repository contained open security blockers, non-functional
> billing, an unguarded administrator surface and client-side authorization
> code. They also contradicted `todo.md` in the same repository. They were
> rewritten because a status document that overstates readiness is a safety
> problem, not a marketing asset.

**Current status: production-hardened preview. Not a general-availability launch.**

| Area | State |
| --- | --- |
| Application build | Green. `npm run verify` (lint → typecheck → test → build) passes. |
| Automated tests | 3023 passing, 0 failing, 2 environment-gated skips. |
| Lint / typecheck | Enforced in CI. 0 lint errors, 0 type errors. |
| Dependency audit | 0 critical advisories. Remaining high advisories are recorded in `docs/SECURITY_DEPENDENCY_EXCEPTIONS.md`. |
| Static analysis | CodeQL runs on push, pull request and weekly. |
| Authorization | Enforced by Postgres RLS and `SECURITY DEFINER` functions, not by the browser. |
| Administrator surface | Guarded by `RequireAuth` + `AdminGuard`, with the administrator check performed by the database. |
| Security audit trail | Written server side only. Client inserts are revoked. |
| Billing | **Not generally available.** Test/sandbox checkout is off by default; no live merchant account exists. |
| AI providers | Available only through the authenticated Edge Function endpoints, which fail closed when unconfigured. |
| Deployment target | Not fixed. The build output is a static SPA; the hosting platform and domain are still an owner decision. |

## What still blocks a general-availability launch

These are owner decisions and external verifications, not code defects:

1. **A hosted deployment target, TLS certificate, custom domain, logging and a
   rollback plan.** See `DEPLOYMENT_GUIDE.md` for the procedure.
2. **Apply the new migration** `supabase/migrations/20261124191500_retire_disable_rls_and_secure_security_logs.sql`
   and **deploy the new Edge Function** `security-event-ingest`. Both are
   required for the security fixes in this pass to take effect.
3. **Two-account isolation acceptance against the real target deployment.**
   The database policies are reviewed, but isolation has not been proven
   against the deployed database with two live accounts.
4. **A real-browser pass over every advertised route**, in desktop and mobile
   viewports, with the deployed configuration.
5. **Legal and commercial prerequisites for payments.** No merchant entity,
   tax registration or acquiring agreement exists, so paid checkout must stay
   disabled. `SAAS_STRIPE_SAUDI_BUSINESS_SETUP_2026-11.md` lists the open
   decisions.
6. **Error monitoring.** The client error boundary logs to the console only;
   no error reporting service is connected.

## Release rules

* A capability is described as available only when it has been verified
  end to end against the deployed configuration.
* Simulated, mocked or roadmap behaviour is labelled as such in the product
  itself, not only in the documentation.
* Frontend flags are never treated as a security boundary.
* `CONTRIBUTING.md` remains the source of truth for the review process.
