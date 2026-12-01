# Phase 84 — guarded private staging upgrade candidate
PR 993 merged; all ten PR workflows passed including actual private IPC
and PostgreSQL fence revocation. Manual live KVM acceptance not verified.
Base: ae3e7193693e01c884154754e9786321c80873e7.
The offline generator composes the four exact Phase 70/71/73/81 SQL
candidates in one transaction against the already-installed Phase 64
assessment. It validates the existing dormant Edge and browser source
locks, refuses active work, enabled budgets, nonempty assessment data,
unexpected role/schema collisions or legacy privilege drift, and
verifies the final private role/function catalog, RLS, trigger and
unchanged existing range/assessment rows. There is no backfill, no login
credential and no activation. An identical rollback-only twin and
SHA-256 manifest are produced for review.
CI rehearses the package on disposable networkless PG17 with existing
terminal fixtures, including active-session refusal, role collision,
rollback, commit and repeat refusal. Historical deployment evidence
and deployed migration files are unchanged.
Do not execute either SQL package remotely without separate explicit
staging approval, independent project verification, baseline live
catalog readback, actual managed-role and exposed-schema review.
The legacy dormant Edge assessment cannot use the new restricted
roles; future credentialed adapters must be separately reviewed.
The package is not proof of live Auth, physical host, TLS ingress,
staging compatibility or release authorization. No automatic deploy.
