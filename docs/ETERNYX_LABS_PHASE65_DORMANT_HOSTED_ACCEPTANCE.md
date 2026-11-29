# Phase 65 — dormant hosted assessment acceptance
Phase 64 merged at b63cec5a386b388329ebb8eac93dca4c3bfc7d04, all three workflows passed. Approved staging-only
deployment applied migration 20261129174112_labs_phase64_dormant_http_assessment
(transaction SHA-256 3c6de563f17c905160136539dfd539f6db298ba83bb4d63b718f253af1d2dfec).
Edge ctf-range-assessment v1, JWT on, all six deployed files read back equal.
Management bundle SHA-256 942ea11bf6d340b781a2a2d4612e88338c6ea2ec421c7c15cbac400df52ef7cd.
Existing five Auth IDs and two complete stopped-session rows preserved.
Read-only live catalog on November 29 confirms 3 private RLS tables and 3
service-only invoker RPCs, disabled policy, two distinct stopped-session
owners, zero observations and grades. Eleven SQL reads (five users
times two sessions, plus null inputs) all returned unavailable. This is
a negative database observation, not proof of isolation of populated grades.
The assessment endpoint intentionally returns the same 503 before its
internal auth/RPC path; gateway JWT behavior requires separate live tests.

New fixed-scope runner uses existing staging environment variables and
fresh JWTs for the two owners of the existing stopped sessions. It verifies
Auth identities, Edge-owned session inventory, own/foreign/missing dormant
read response, no-store/security headers, method denial, private assessment
REST tables and missing/invalid JWT rejection. No writes, no submission,
no grant issuance, no test accounts created. Six offline tests; manual
workflow main-only approval I_APPROVE_LABS_DORMANT_ASSESSMENT_READONLY.
If credentials are absent or expired, or stopped sessions aren't owned by
the supplied accounts, the run fails closed. Do not paste JWTs into chats
or logs. Existing environment secrets must be configured by the operator.
Actual live HTTP run pending. The locked endpoint cannot establish
positive grade access or positive internal Auth/RPC integration, which
requires a separate reviewed test scope and real runtime evidence.
No production change, paid resource or activation.
