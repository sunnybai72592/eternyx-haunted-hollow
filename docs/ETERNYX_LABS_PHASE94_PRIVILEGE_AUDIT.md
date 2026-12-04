# Phase 94 — staging ingress privilege audit

Phase 93 merged in PR #1039 with composed and full CI passing. This phase provides a source-pinned offline package for a read-only catalog audit. The package builder never initiates connections.

Generate the manifest with `node scripts/labs-ingress-privilege-audit.mjs --manifest mhodwvypfbxafamkrgsk` and SQL with the same command using `--sql`. Independently verify the staging destination and obtain explicit permission before executing SQL. The SQL uses a read-only repeatable-read transaction and rollback. Output is aggregate counts and booleans only.

The audit checks the existing NOLOGIN caller role, target function ownership and permissions, application schema CREATE, relation/column and sequence privileges, reachable additional routines (including PUBLIC grants), explicit PUBLIC default ACL entries, absent login, disabled provider/spend/assessment and quiescent sessions/leases/grants. A nonzero exposure count is a blocker for review, not permission to revoke shared grants. The future login itself is not audited; implicit defaults and managed creator privileges, platform functions, database-level privileges, actual login and independent host provenance require separate review. Never change broad PUBLIC grants automatically.

CI uses the existing networkless composed database and deliberately introduces a disposable PUBLIC relation and routine exposure to verify detection and removal. No live roles, credentials, real accounts, database writes or activation. Next: approved staging read-only audit, then a narrowly reviewed actual login rollback rehearsal only if catalog and host boundaries permit it.
