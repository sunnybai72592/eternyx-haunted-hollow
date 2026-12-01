# Phase 89 — staging credential adapter candidate
Phase 88 migration 20261201135342_labs_phase88_dormant_private_upgrade
was applied to Staging only; checksum d8877300fb3097ff6c28b63fc5ac437c62740fc42da7a21e9f9b15b16681e0bb.
Postflight verified seven NOLOGIN roles, six private functions, two
empty private tables, preserved 14 accounts and four sessions, and
disabled provider, spend, assessment. Data API exclusion user-confirmed.
The fixed staging Auth adapter uses only the publishable key and
GET /auth/v1/user, rejects foreign issuers, expired/malformed claims,
anonymous or mismatched user results, redirects and oversized bodies.
It does not treat decoded claims as authentication. Immediate Auth
session revocation is not established by getUser alone.
The database adapter accepts only fixed parameterized SQL and checks
actual current/session user, restricted role attributes and exclusive
inherited ingress caller membership. No SET ROLE or broad key fallback.
The composed networkless PG17 test creates a disposable local login
with no password, exercises two synthetic users and rejects privileged
login, excess membership, expired lease and takeover. No live login
or credential is created. The trusted query transport is injected;
TLS certificate validation, actual driver parameter binding and
cancellation, credential custody, live Auth/session revocation and
independently reviewed host enrollment remain separate work.
No deployed migration, production, provider or infrastructure changes.
