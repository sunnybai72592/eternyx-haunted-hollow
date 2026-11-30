# Phase 80 — composed grant authorization
PR 974 merged at 4723517cb2823e83dde505e1e4f0e0343d994547; both PR workflows passed, manual staging
job skipped. This change extracts the actual access-check authorization
core into its existing shared module. The Edge route retains the hard
source lock, proxy secret validation, request method and bounded parser.
The core rejects unknown/anonymous/malformed identity, invalid requests,
non-Boolean SQL results and exceptions. It derives user ID only from
trusted Auth getUser and sends only a hashed grant to the existing RPC.
The disposable PG17 lifecycle uses the real host RangeAccessVerifier,
the same authorization core and actual SQL with simulated Auth and HTTP.
Tests cover two owners, wrong/missing grants, invalid/anonymous identity,
expiry, stale heartbeat, ingress disablement, stop and session expiry.
No new database migration or changes to staging. The shared source
change affects dependent function bundles; deployment needs separate
source review and explicit approval. The existing SQL check does not
establish live worker fence or dedicated-host identity: those remain
release blockers. No real Auth, live KVM or public ingress acceptance
is claimed from this rehearsal. No activation or paid resources.

## Release-evidence compatibility
The two intentional source changes differ from the original historical
deployment pins. Do not replace historical observations or mark deployment
current. The explicit offline candidate check pins both exact new Git
blobs while requiring all remaining historical pins to match. Any other
change, including modification of either candidate blob, fails that check.
The default historical comparison still exits nonzero on drift.
This is source-only reconciliation, not authorization or deployment evidence.
