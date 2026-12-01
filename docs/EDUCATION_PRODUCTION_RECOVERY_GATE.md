# Education recovery gate — review only

PR #982 passed CI and synthetic browser integration. The live production project reported ACTIVE_HEALTHY, but two read-only dependency inventory SQL attempts failed with connection timeout. Do not restart or change production. Live dependency verification remains blocked; an empty/unavailable inventory is NOT evidence of compatibility.

## Offline evidence
Extend the previously passing composed rehearsal with custom-format logical pg_dump/pg_restore before and after upgrade, into separate databases inside the same network-disabled disposable PostgreSQL container. Compare deterministic fingerprints for every public/auth ordinary table and complete normalized schema dumps including privileges, policies, triggers, and definitions. Post-restore replay 31 metadata checks, historical/billing preservation and real role-bound official grade/foreign access/answer-key/entitlement probes. No archive or raw row output uploaded; temp files deleted. All identities and billing rows are synthetic. CI pending. Shared cluster roles already exist; this does not prove cluster-level role restoration, Supabase platform settings, Auth configuration, storage or a real production backup.

## Release blockers
- Re-establish authorized read-only production connectivity and inspect catalog inventory in scripts/sql/education-production-review-dependencies.sql. Function body text matching is only a candidate heuristic; inspect dynamic SQL, edge functions, legacy routes, views, triggers, ACLs and transitive dependencies separately.
- Verify actual production backup availability, retention, restore point and an independently approved isolated restore target. Record restore evidence, permitted outage, RPO/RTO and operator recovery steps before any live upgrade. Never restore a stale snapshot over unrelated active workloads; prefer coordinated rollback or forward fix under separate explicit approval.
- Review shared billing foundation and exact plan eligibility policy. No provider activation, credit grants or charges authorized.
- Production protected frontend flags remain locked. No production migration/deployment authorized.

No paid infrastructure or live database changes. No actual production backup claimed.