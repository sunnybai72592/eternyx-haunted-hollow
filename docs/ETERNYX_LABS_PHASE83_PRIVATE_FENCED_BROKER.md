# Phase 83 — private fenced broker
PR 986 merged at d264d7ad4a8636f6ac192a0a26e7a5ddf51036a1; all six PR workflows passed including actual
private SQL and loopback response suppression.
The runtime verifier factory brands each immutable verifier with its
bound session in a private WeakMap. A separate fenced-only broker
entrypoint rejects legacy verifiers, wrong-session brands and arbitrary
duck-typed objects; existing legacy regression remains unchanged.
The manual fixed guest diagnostic now selects the networkless,
privilege-dropped child with a synthetic Auth/SQL fenced adapter.
A distinct disposable PG17 rehearsal connects the actual Python
gateway over inherited socket IPC to the fenced Node broker and
actual restricted SQL checker. It expires the lease at the fourth
check, requires two fixture guest exchanges and five actual SQL checks,
and verifies response suppression and no subsequent forwarding.
The PG test runs as the CI runner, not under the isolated UID; the
isolated test uses fixture SQL. Neither proves a real Auth session,
live guest, independent host attestation or hosted credential custody.
The manual live KVM workflow remains explicit main-only approval.
No deployed Edge or migration changes, production, paid infrastructure,
network exposure or provider activation. Real Auth/SQL adapters and
an independently approved host are still required.
