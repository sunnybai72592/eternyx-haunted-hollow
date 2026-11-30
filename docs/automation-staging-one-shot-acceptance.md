# Phase 4G — operator-supervised, one-shot scheduler acceptance

**Not a production feature, automatic migration, or release authorization.** The ordinary worker source and 22 Automation migrations remain unchanged. Use only the independently verified Eternyx Staging project `mhodwvypfbxafamkrgsk`. Do not expose the private schema. Do not schedule cron. Do not enable the global scheduler.

## Reviewed package

- `scripts/automation-staging-one-shot-gate.sql` is a temporary operator-installed SQL package, not a migration. Install in one transaction only after reviewing the target, empty gate and dormant scheduler. The private arm RPC is not executable by service_role or browser roles.
- `scripts/automation-staging-one-shot-worker.ts.txt` is a staging-only source variant, derived from ordinary worker Git blob `4d6ac5574e4e08272c773be0ef425ab7544ce7b1`. If independently approved, deploy it ONLY to the staging worker under its original entrypoint path `supabase/functions/automation-scheduler-worker/index.ts` with the reviewed original dependency closure and JWT policy. Never copy the variant to production or run the normal release deployment while this temporary package is installed.
- The worker requires its existing server-side secret, exact staging URL, and an explicit acceptance_tick request. The normal tick never consumes a test ticket. The test path does not run the global retention sweep.

## Acceptance sequence (separate explicit operator approval required)

1. Independently verify project identity, deployed versions, no outstanding schedules or leases, the global scheduler disabled, and the dedicated test accounts. Install the package transactionally; deploy the staging-only variant. Check all grants, private schema and trigger definitions. Do not arm during installation.
2. Sign in as dedicated account A using a fresh password locally; create one workflow named exactly ETERNYX scheduler once followed by a generated UUID, set its schedule policy, and save one disabled encrypted schedule through the authenticated API. Verify owner B cannot see or modify it. No direct plaintext/ciphertext fabrication for runtime acceptance.
3. Operator reviews that exact fixture and calls the private arm function with its schedule ID. The ticket binds schedule and workflow revisions and expires in five minutes. One claim consumes it; the lease is no longer than 90 seconds or the remaining window. No automatic retry. Never share worker secrets in chat.
4. Call the staging worker once with the trusted worker credential and the exact acceptance action. Verify one completion, encrypted output retrieved as A, denied as B, repeat acceptance tick processes zero, and ordinary scheduler remains disabled. The worker uses its existing real execution/encryption/completion path.
5. Delete only the exact owned disposable workflow/schedule after completion or confirmed lease expiry. The ticket cascades on schedule deletion. A crash can leave an enabled fixture with an expired lease; no new claim is permitted and the global enable fence remains until fixture cleanup. Do not bypass this fence. Do not claim active process termination.
6. Independently confirm no ticket, schedule or lease remains, preserve the intended run receipt, restore the ordinary staging worker, and remove only the temporary package objects. In a transaction, with an empty gate and global scheduler disabled, drop the two named triggers, the public one-shot claim RPC, the private arm and trigger functions, the gate table, then its private schema. No CASCADE. Reconcile existing catalog fingerprints again.

## Executed evidence

A rollback-only test on the actual hosted staging PostgreSQL database on 30 November 2026 installed the exact reviewed gate SQL within a transaction, created two disposable fixture workflows/schedules using the existing two confirmed accounts, and verified operator-only privileges, unarmed denial, wrong-owner arm denial, global enable denial, ordinary tick denial, expired authorization denial, single target claim, foreign schedule untouched, duplicate claim denial, real completion RPC and result metadata, immediate completion disarm, duplicate completion denial, and disabled global state. Input/output ciphertext values in this SQL-only test were synthetic. Rollback removed the temporary schema and fixtures; global scheduler stayed disabled. This is not an authenticated Edge invocation or real encryption evidence. New VM tests exercise the actual staging variant with injected synthetic database responses and real pure workflow/crypto functions; CI has not yet been observed.

Production untouched. No paid infrastructure. No activation, worker deployment, ticket, or persistent SQL change in this PR.
