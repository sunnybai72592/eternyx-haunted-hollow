# Phase 10 — atomic capacity-hold rehearsal

This is a database-only rehearsal, not actual capacity allocation. Two unexpired
unreleased holds per owner, at most four CPU cores, 4096 MiB memory and 20 GiB
storage in aggregate. Each hold expires after its plan's 15–60 minute duration.
These conservative test limits are not subscription or provider quotas.
Owner-specific advisory transaction locks serialize admissions in READ COMMITTED;
different isolation modes fail admission. Fixed slots bound record growth.
Generated immutable plan-instance UUIDs bind requests and releases to the exact
plan, even after a slot is replaced. Same-request retries return the existing
state, conflicting retries fail, and release/expiry cannot resurrect a hold.
An instance has one hold lifecycle; replacement removes dependent rehearsal
metadata. Idempotency history is retained only while that plan exists, so this
is not a durable real provisioning ledger.

Authenticated users can read only their own metadata. Anonymous sessions cannot
read it. Browser and anonymous roles cannot call the two service-only SECURITY
INVOKER RPCs or write the hold table. A future trusted service must independently
authenticate the owner and fence provider reservations; none is introduced here.
No API adapter, job queue, workers, provider secrets, provider traffic, payments
or activation flags. No changes to the existing Docker execution controls.

CI composes reviewed Phase 8, 9 and 10 candidates in network-isolated PG17,
exercises release, expiry, stale instance and cross-account rejection, and
competes for the final available quota slot with two database transactions.
Source and CI acceptance do not prove hosted deployment or real capacity.

Staging application requires separately approved exact-source reconciliation in
dependency order. Verify catalog grants, RLS and two-account rollback-only
acceptance before adding a protected service adapter. Actual capacity, global
provider budgets, durable audit, recovery fencing, host isolation, live
credentials and independent physical-host tests remain separate release gates.
No production or paid infrastructure activation is authorized.
