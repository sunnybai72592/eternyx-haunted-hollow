# Phase 93 — restricted login rollback and two-account rehearsal

Phase 92 PR #1036 merged with all eight workflows passing. This phase adds a rollback-only role candidate to networkless PostgreSQL 17 CI. No real staging connection, migration, login password, database modification or provider activation is performed.

The candidate is NOLOGIN, passwordless, expired and limited to one connection, with exactly one inherited caller membership and no SET or ADMIN option. Catalog checks reject unexpected private function, schema or direct Labs table/column privileges. The transaction rolls back and verifies the identity is absent. The local marker is an accidental-use guard, not independent proof of host identity.

The disposable two-account acceptance revokes the only caller membership, demonstrates denial for both accounts, restores scoped membership, disables login and drops the local identity. Synthetic Auth remains synthetic.

Before any Staging rehearsal: independently verify the database target, host and Phase 88 catalog; obtain explicit rollback-only authorization; review effective privileges across all application schemas, PUBLIC grants and managed creator memberships. The disposable PG17 fixture does not prove these live boundaries. A separate approved real role lifecycle with password custody, expiry, login disablement, active connection termination and cleanup remains required. Two real disposable accounts, real Auth revocation and reviewed host acceptance remain outstanding. No deployment or activation is authorized.
