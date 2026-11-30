# Phase 67: live fixed transcript to evidence verifier
Staging assessment v13 was deployed from merged PR 887. November 30
17:36 UTC logs corroborate the operator's successful fresh-auth workflow:
two sign-ins and session reads 200, six dormant 503, six private REST
403, two method 405, two missing/invalid credential 401. This is dormant
HTTP acceptance, not evidence of populated grades or a running provider.
The existing explicitly approved disposable runner now pipes the five
actual fixed HTTP response byte strings after guest recovery and cleanup
to the same Node evidence verifier used by the assessment rehearsal.
It verifies each response digest, exact bytes, a diagnostic ephemeral
Ed25519 signature and cross-session replay denial. The handoff is
bounded, final-line-only, and never prints response bodies or keys.
No persisted keys, external network from the verifier, database RPCs,
real learner bindings or admission. An operator-supplied transcript can
still be fabricated; this is not independent host attestation.
Offline tests exercise the boundary. Actual KVM run requires the existing
manual approval on main. Dedicated physical host, reviewed independent
key and workload identity binding, positive grade isolation remain open.
