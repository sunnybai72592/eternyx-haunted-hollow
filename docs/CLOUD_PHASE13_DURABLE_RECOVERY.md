# Cloud Phase 13 — durable recovery and dormant worker fencing

Phase 12 PR #972 merged with its HTTP contract and build checks passing;
the new HTTP service has not been deployed. Phase 13 is a separate staging
SQL candidate, not an automatic migration or a worker deployment.

The recovery ledger persists accepted owner/request/plan identity, initial
hold timing, release timestamp and bounded reconciliation result independently
of the resource plan. Removing an intent or plan removes its hold but no longer
removes the request receipt. Reusing an old key for a different plan is denied;
retrying a deleted plan returns plan_retired. Completed reconciliation receipts
can be recovered with the same exact fence and result. Deleting an entire Auth
account still cascades its ledger as part of account cleanup.

Per owner, at most 64 admitted recovery records are permitted through the
service admission RPC. The limit is fail-closed; no automatic purge is allowed.
The initial candidate backfills any existing holds; it must be applied while
all hold mutations are dormant. Do not run concurrently with an active service.

A service-only claim increments a per-request fencing generation, allows only
one current lease, caps each lease at 30 seconds and the hold expiry, and permits
at most three attempts. Finish requires matching owner, request, immutable plan
instance and current generation. Stale or expired leases, released or deleted
holds and changed terminal results are rejected. A lost result response can be
retried idempotently. Evidence result is only verified or needs_review; these
values do not certify actual host execution. The authenticated browser has
owner-scoped read only. No runner, scheduler, command transport, provider call,
worker credential, actual resource allocation or execution permission is added.
Both old hold RPC signatures are preserved, and the dormant HTTP contract now
recognizes retired-plan and history-limit errors.

CI first replays Phase 8–10 and concurrent quota admission, then applies Phase
13 and exercises backfill, lease takeover, stale results, cross-owner denial,
release, plan deletion, exact retries and the history bound. Expiry is simulated
only in disposable PostgreSQL test data, not by changing clocks or real jobs.
Separate approval is required for exact-source staging deployment, rollback-only
acceptance and initial dormant HTTP deployment. Real hosted HTTP/browser tests,
provider-side atomicity, durable operational audit, actual worker identity and
host isolation remain outstanding. Keep execution and billing disabled.
