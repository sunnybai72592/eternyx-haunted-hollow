# Phase 86 — managed administrator compatibility
Phase 84 rollback-only staging attempt on merged PR 997 matched CI hash
dfd6ec0bf8392ffbd8a8d838fb9f70083655901723b4f0b83f6397a07aec7a5c.
It failed with SQLSTATE 42501 (must be able to SET ROLE to observe_owner).
Read-only postflight verified unchanged 14 accounts, four sessions,
no new roles/schema and dormant provider/assessment/spending.
The generator keeps the four original candidate blob pins unchanged,
defers exactly six owner-transfer statements until all definitions,
ACLs and trigger are established, then applies temporary SET-only
membership for the current non-superuser deployer and temporary CREATE
on the private schema for the three destination owners. Both temporary
permissions are removed before the final catalog checks.
PostgreSQL 17 role creators retain bootstrap-granted ADMIN-only
membership; that is an existing managed-administrator trust boundary,
not an application login or an effective SET/INHERIT permission.
See https://www.postgresql.org/docs/17/role-attributes.html and
https://www.postgresql.org/docs/17/sql-alterfunction.html.
CI explicitly logs in as a disposable CREATEROLE non-superuser and
tests rollback, commit, and no effective role access. Original source
candidates and historical deployment evidence remain intact.
No staging changes in this PR. New checksums require review and fresh
rollback-only approval. Managed service defaults and Data API exposure
still require separate live verification before permanent deployment.
