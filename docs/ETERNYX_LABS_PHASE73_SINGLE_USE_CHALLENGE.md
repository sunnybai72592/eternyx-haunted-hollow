# Phase 73 — server-issued observation challenges
PR 942 merged at 420cf81631113b8b3a690889dbdea8f71cc43acc; all eight PR workflows passed.
This disposable PG17 candidate adds a private one-challenge-per-session
ledger and distinct NOLOGIN issuer caller, with no direct table access.
Issue only for a running owner-bound session and current worker fence,
reviewed bundle and enabled rehearsal policy. The database generates
the nonce and bounds expiry to 60 seconds, lease and session lifetime.
The observation wrapper checks exact binding and consumes the challenge
in the same transaction as successful admission. An expiry during
admission aborts that transaction. Unknown, mismatched, expired and
consumed challenges fail; the issuer cannot admit observations.
An expired challenge cannot be reissued for the same session in this
candidate: fail closed, a new authorized session is required.
Composed CI uses actual SQL, distinct synthetic reviewer/runtime keys
and emulated callers. The host still needs to receive the challenge and
produce live evidence through an independently reviewed transport.
No schema migration, remote deployment, login roles or paid resources.
