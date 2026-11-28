# Phase 60 — composed learner lifecycle
Phase 59 merged at 653164803e54249e022d69cffb8c8ac275781462; seven GitHub workflows passed. Live dual-watchdog
and earlier dual-guest manual receipts have not been independently retrieved.
This PR composes actual PostgreSQL 17 migrations and the dormant assessment
candidate in an isolated networkless container. Real service-role RPCs
queue two synthetic users, acquire a worker lease, claim, report running,
issue opaque hashed access grants, enforce RLS, cryptographically verify
synthetic transcript evidence with an ephemeral Ed25519 key, record and
grade answers, enforce one submission and owner-only read, stop one
session while the other remains accessible, check restart budget,
take over with a fresh fence, reject the stale worker and revoke access
after expiry. A new server-side owner-only result reader strictly validates
the database response. No Edge endpoint, live user, signed real guest
transcript, actual VM boot or physical teardown is involved. The fixture
reports runtime state through the real RPC but cannot attest a host.
The CI container is destroyed, the provider and grading policy restored
to disabled, and no staging or production changes or paid resources occur.
Hosted JWT verification, real ingress, provider integration and physical
cleanup remain separate acceptance gates. Phase57 spend freshness candidate
is not deployed and this test does not reserve real or synthetic USD.
