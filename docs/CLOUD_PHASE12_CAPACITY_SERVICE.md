# Cloud Phase 12 — protected capacity rehearsal HTTP adapter

Phase 11 deployed Phase 8–10 candidates in staging and passed the composed
database suite with the two receipt-verified accounts inside a forced rollback.
Migration versions: 20261130210228, 20261130210230, 20261130210233.
The service calls only those deployed hold/release RPCs.

POST /functions/v1/cloud-capacity-rehearsal
- {"action":"list"} returns a bounded owner-only plan/hold snapshot.
- {"action":"hold","slot":1,"planInstanceId":"<uuid>","requestId":"<uuid>"}
  uses an exact immutable plan instance and caller-supplied request UUID.
- {"action":"release","planInstanceId":"<uuid>","requestId":"<uuid>"}
  releases only that exact rehearsal hold.

Owner identity comes from server-verified Auth, not JSON. Anonymous or unknown
identity fails closed. The request body is limited to 1024 bytes, extra fields
are rejected, output is no-store, and unknown database errors are not echoed.
The list validates row ownership, cardinality and hold/plan consistency. List
time is a snapshot; it is not provider telemetry.

Only the exact Eternyx Staging Supabase URL is accepted. Mutations remain
disabled unless BOTH CLOUD_CAPACITY_REHEARSAL_GATE exactly equals
I_APPROVE_STAGING_CAPACITY_REHEARSAL and CLOUD_CAPACITY_REHEARSAL_OWNERS contains
exactly two distinct, comma-separated approved disposable owner UUIDs including
the authenticated caller. Keep both secrets absent for initial deployment.
These variables are separate from all existing Docker execution settings.
Never add the gate to production. No provider calls, commands, physical capacity,
credentials, billing or worker are present. The adapter always returns false
for actual_capacity_reserved and execution_authorized.

## Independent staging approval required

First verify the merged source and staging catalog, deploy only the new
function with JWT verification enabled, and prove unauthenticated/invalid
JWT rejection, authenticated A/B list isolation and disabled mutations. Do not
deploy unrelated functions. A later, separately approved bounded rehearsal can
temporarily enable the two-account gate, use exact request UUIDs for hold/release
and retries, verify cross-account denial and quotas, then remove both variables.
Keep execution disabled and preserve unrelated workloads. No browser mutation
UI is enabled in this phase.

The mocked HTTP contract and earlier live PostgreSQL acceptance are separate
evidence. Hosted Auth/HTTP/browser testing, durable idempotency across deletion
of a plan, trusted worker fencing and actual provider admission remain pending.
A failed or lost response does not prove that a mutation did not commit;
reconcile by listing and retry the exact existing request UUID, not a fresh
request. Deleting a plan cascades rehearsal metadata, so the current ledger is
not a durable real provisioning audit.
