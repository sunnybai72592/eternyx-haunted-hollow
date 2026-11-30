# Workspace Phase 59 — staging deployment qualification and operator entry point

PR #925 merged, all five workflows succeeded. Workspace PG17 run 46484401394, job 142079972912, confirmed the cascade candidate and readiness ACL regression. The reviewed SQL, drill and five Edge Function entry/shared files match PR head 1288f1105c8b0a2f2fef413cfd684065fe60455f byte-for-byte on merged base 60309331632a2177e3f50e0f324b8a2697198f41.

Staging read-only preflight: zero tagged Workspace fixture accounts, team spaces, private projects and Workspace bucket objects; cascade repair absent; readiness function absent. The Phase 58 migration receipt retains all 14 exact SQL hashes, but API-generated migration versions remain different from source. Do not replay or repair history in this phase. The candidate is still outside the automatic migration chain; use Supabase CLI migration new and review the exact payload before any actual deployment. No production mutation or actual account deletion authorization.

## Windows operator path — genuine authentication

From a fresh merged checkout with Node 22+ and npm ci completed:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\run-workspace-staging-acceptance.ps1 -Mode Provision
```
Enter APPROVE, then the staging-only keys in the hidden local prompts. The wrapper creates a fresh ACL-restricted receipt directory outside the repo, writes the protected receipt and never passes secrets as command arguments. Do not share the receipt. Stop on any partial failure. Do not blindly reprovision or delete fixtures.

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\run-workspace-staging-acceptance.ps1 -Mode Suite
```
Enter APPROVE and the local receipt path. Runs config check, then the five authenticated read/Storage/concurrency/Realtime/revocation stages. Revocation persists on the dedicated test team. No admin key needed for this mode. The wrapper clears inherited Workspace config values during execution; sanitized error codes only. Windows execution has not yet been verified here; offline source regressions are not a live wrapper test.

## Separate deployment gate

Only after formal migration review and explicit staging approval: apply the cascade/readiness repair, verify its restricted execution and ordinary audit/cascade regressions, then deploy the reviewed delete-account Edge Function bundle. Confirm check-only eligibility with a separate fixture before any destructive deletion, which needs distinct explicit approval. No shared-history anonymization/transfer policy is approved. Existing four-account collaboration fixtures are not account-deletion targets. No production, paid resources, actual Auth provisioning or endpoint changes performed in this phase.
