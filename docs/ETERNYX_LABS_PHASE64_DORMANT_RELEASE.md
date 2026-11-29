# Phase 64 — dormant staging assessment deployment package
Phase 63 merged at 485c796cebd6dc4ee95b9442b8d277715aa0f3fb; all three GitHub workflows succeeded.
Read-only management inspection of Eternyx Staging on November 29:
healthy PostgreSQL 17, all five existing LABS functions active with expected
JWT policies; assessment tables/RPCs 0/3 and 0/3, assessment Edge absent.
Five Auth users, two stopped session rows, no live leases or grants.
Provider and spend defaults remain off. These are point-in-time
observations, not source readback or authentication acceptance.

The offline generator composes the already rehearsed candidate, baseline
catalog checks, quiescence gate and atomic post-deployment checks. Exact
staging ref required for generation, but SQL itself cannot authenticate
the target project; the operator must verify the connector/project before
application. The generator emits no remote commands. SHA-256 manifest
covers source and composed SQL plus Edge entry and shared dependencies.
No automatic migration in supabase/migrations, no broad db push.
CI rehearses rejection with queued workload, preservation of existing
terminal fixtures, default-disabled assessment and refusal to reapply.
The package has not been executed against staging.

After green CI and separate explicit approval: refresh staging inventory
and baseline checks; apply only this exact guarded SQL as one named
staging migration (use management migration interface); deploy only
ctf-range-assessment with JWT enabled and dormant source unchanged;
read back catalog and bundle, check existing records and unchanged
provider/spend controls. Verify negative HTTP/auth behavior separately.
Do not change production, create test users, set enable flags, activate
grading, launch guests or enable paid resources under this approval.
No hosted user acceptance or runtime capacity claim.
