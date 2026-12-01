# Phase 14D — capacity readout and short-lived rehearsal gate

Phase 14C V2 hosted acceptance reported 61 checks passed, with four released
durable receipts across two disposable accounts. Independent staging catalog
inspection confirmed zero remaining provider intents, resource plans, holds,
enabled Docker policies and command claims, and four retained receipts.
No physical compute or recovery worker executed.

## Dashboard

The new panel in Cloud & Integrations is read-only and staging-only.
It uses a server-verified identity and pinned access token, calls the existing
list action, and reads the recovery table with an explicit owner filter plus
RLS. The parser rejects stale, foreign, malformed, incomplete or inconsistent
snapshots. Retired receipts survive removal of the corresponding plan.
No activation, hold/release, worker, provider or billing action is available.
Refresh is manual. Snapshots expire after 60 seconds and are cleared on
auth changes, offline or hidden tab. Production does not send requests.

## Changed activation contract (not yet deployed)

The old two-secret activation is no longer sufficient after deploying this
revision. A separately authorized rehearsal must supply all four controls:

- CLOUD_CAPACITY_REHEARSAL_GATE = I_APPROVE_STAGING_CAPACITY_REHEARSAL
- CLOUD_CAPACITY_REHEARSAL_OWNERS = exact two approved UUIDs, comma-separated
- CLOUD_CAPACITY_REHEARSAL_WINDOW = start/end in canonical UTC ISO format
  with milliseconds, e.g. 2026-12-01T10:00:00.000Z/2026-12-01T10:15:00.000Z
  (illustration only; choose actual approved time).
- CLOUD_CAPACITY_REHEARSAL_EMERGENCY_STOP = false (explicit clearance)

Maximum window is 15 minutes; missing, malformed, future or expired values
deny admission. Setting emergency stop to true or removing any of the four
controls denies new mutations once the runtime receives the updated environment.
The fixed deadline also denies new requests even on stale runtime instances.
This is admission control, not cancellation of an already admitted database
transaction. Do not claim instant global revocation or a provider teardown.
Remove all temporary activation secrets after any rehearsal. Keep Docker
execution gates absent or false. No secret or gate is created by this PR.

Deploy only after separate staging approval and source verification. Keep
all four activation controls absent during deployment. Re-run the dormant
HTTP acceptance with account-scoped fixtures adjusted for the existing
four retained receipts. The previous V2 mutation runner must not be reused
unchanged: it assumes the two-secret contract and an empty recovery ledger.
A separately approved new test must preserve those existing receipts, prove
expiry and disarm behavior and reconcile any in-flight request.

This PR adds offline tests for the gate and read model. Hosted desktop/mobile
browser acceptance, real host admission, worker identity, actual provisioning
and provider-level fencing remain pending. No paid infrastructure or production
deployment is authorized.
