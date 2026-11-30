# Phase 72: reviewed runtime signer
PR 938 merged at c0312785d9990385372ccd74721facc61a6ee39a; both PR workflows and all composed PG17
privilege assertions passed. This adds an offline trust primitive with
separate Ed25519 reviewer and runtime identities. A reviewer-issued
authorization pins the runtime public key, approved bundle, worker
owner and fence, and a maximum 15-minute validity interval. A second
runtime signature binds the existing exact transcript signature to the
specific authorization, so old evidence cannot be substituted into a
new fence certificate. Trusted startup configuration pins the review
key and the scoped admission transport; the sender cannot choose
either. The verifier rejects invalid, expired, self-issued or reissued
proofs before RPC. The networkless composed test uses this reviewed path
with generated synthetic keys and actual database grade admission.
No remote listener, database migration, signing key enrollment, real
host attestation or activation. Existing low-level helpers remain for
rehearsal; the scoped observation database caller still trusts its
server to enforce signature verification, and must not be issued to
untrusted hosts. Independent review and secure key custody, challenge
issuance and a deployed restricted transport remain required.
