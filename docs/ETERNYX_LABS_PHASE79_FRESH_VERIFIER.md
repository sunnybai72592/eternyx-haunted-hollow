# Phase 79 — fresh dormant verifier acceptance
PR 969 merged; all five PR workflows passed; the manual live KVM job
was skipped in PR checks. Base reviewed: b170e54b906f132e48b59d8163f6941b070eebf8.
New main-only workflow reuses the two existing staging account secrets
and fresh Auth helper. It validates each account against Auth user and
its isolated never-started stopped session. It refuses active sessions
and shared fixtures. Six fixed probes exercise the actual
RangeAccessVerifier client with fresh learner JWTs and random unissued
grants, for own, foreign and missing sessions. No real proxy secret
is read or configured. Exact dormant HTTP 503/authorized:false with
security headers is mandatory; generic outages do not pass.
The checker lock precedes credential validation, so this is a real
identity plus dormant endpoint denial test, NOT validation of a real
proxy credential, grant or active account-to-guest authorization.
No mutation RPC, grant issuance, new account, runtime activation or
production target. Two ordinary Auth sessions are created only on
explicit manual approval. No tokens, account IDs or raw bodies logged.
Offline tests use fixture responses. Live KVM and this staging check
must still be run on main; no success claimed from source alone.
