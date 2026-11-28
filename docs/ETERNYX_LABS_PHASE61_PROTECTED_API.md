# Phase 61 — dormant protected learner assessment API
Phase 60 merged at 92c259313ef2e8655c7cc6d9ed274791cd283707; eight GitHub workflows passed.
The new Edge entry uses the existing getUser authentication helper,
gateway JWT validation, a hard source activation lock and two operator flags.
It cannot become available by changing environment flags alone.
The runtime-neutral core validates exact request shapes, bounds body bytes
and media type, derives account identity from verified non-anonymous Auth,
hashes the session grant, calls only the two candidate learner RPCs, and
returns only the validated grade. Cross-account absence is indistinguishable
from unavailable results. No access token, transcript, raw error or host
identifier is returned. Seven offline HTTP contract tests with injected
Auth/RPC dependencies. Existing composed real PostgreSQL and Ed25519 tests
remain the preceding evidence, not actual hosted API tests.
No deployment, database migration, policy change, real user test or frontend
activation. Hosted JWT compatibility, API rate limits, live session
revocation and actual guest evidence must be accepted in separate staging
review before changing source locks. UI integration follows separately.
