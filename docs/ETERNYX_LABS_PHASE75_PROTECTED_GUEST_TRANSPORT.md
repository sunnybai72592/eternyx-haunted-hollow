# Phase 75: protected fixed guest transport
PR 950 merged at 3bbe34c67925b9ac629a8939beeea9cf692aba8a; all five pull-request workflows passed.
The existing fixed microVM runner now includes an in-process adapter for
five exact exercise requests over the already-attested guest socket.
The trusted controller owns the socket, session, deadline and verifier.
The caller cannot select destinations, arbitrary paths, request bodies
or headers. Require exact Boolean authorization before the exchange and
again before returning a bounded validated response; attest the guest on
both sides. No learner credential is forwarded. No listener, remote
network or arbitrary execution is added.
The approved manual live HTTP workflow on main now requires the new
sanitized acceptance receipt, in addition to the prior transcript check.
It exercises five positive exchanges, synthetic cross-session and
foreign credential denial, route refusal, response-stage revocation and
denial before subsequent forwarding. Offline tests cover the same
adapter with fixtures and failures. The live run has not been performed
by this PR. The verifier in this diagnostic is deliberately synthetic;
real Auth-backed access, actual account/session mapping, independent
host admission, remote TLS ingress and separate approval remain open.
A response suppressed after revocation does not undo an upstream action.
No staging database changes, production changes or activation.
