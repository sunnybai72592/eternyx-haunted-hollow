# Phase 76 — private verification broker
PR 955 merged at 3c8855cebd2fe04a67c4980b21b43af9c687b47c; all five corrected PR workflows passed.
The live KVM job was skipped on the PR. The Phase 75 manual
live HTTP exercise is still required.

A private inherited AF_UNIX socketpair connects the fixed Python guest
controller to a separate Node verification broker. The broker reuses
RangeAccessVerifier, whose only HTTPS destination is the existing
staging access-check function. The fixed guest path accepts the
new verifier callable without forwarding grant/JWT to the guest.
One outstanding request, fixed session, exact sequence, bounded
frames, short deadline, literal Boolean response and no listener.
Malformed or mismatched responses poison the Python connection;
disconnection, denial, verifier errors and expiry fail closed.
The test launches actual Python/Node IPC with synthetic verifier
responses and fixed guest bytes, including response-stage revocation.
No real account or Edge network request is made by the test.
A trusted launcher must still create the socketpair, separate the
privileged controller and unprivileged verifier identity, close
inherited descriptors, protect the dedicated proxy secret and
verify the real worker/session mapping. No launcher, deployment,
public ingress, real Auth acceptance, or provider activation here.
No database or paid infrastructure changes.
