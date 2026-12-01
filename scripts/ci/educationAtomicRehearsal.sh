#!/usr/bin/env bash
# Only a restored disposable CI database. Never connects to hosted Supabase.
set -euo pipefail
container=education-prod-composed-ci
target=education_restore_before
[[ "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$container")" == none ]]
db(){ docker exec -i "$container" psql -X -qAt -U postgres -d "$target" -v ON_ERROR_STOP=1 "$@"; }
[[ "$(db <<'SQL'
SELECT CASE WHEN to_regclass('public.education_ci_upgrade_baseline') IS NOT NULL
 AND to_regclass('public.education_ci_billing_baseline') IS NOT NULL
 AND to_regclass('public.plan_entitlements') IS NULL
 AND to_regclass('public.education_lms_courses') IS NULL
 AND EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.user_attempts'::regclass AND conname='user_attempts_user_id_fkey' AND confrelid='public.users'::regclass)
 THEN 'legacy_synthetic' ELSE 'blocked' END;
SQL
)" == legacy_synthetic ]]
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
node scripts/ci/educationAtomicCandidate.mjs --offline-review > "$tmp/candidate.sql"
snapshot(){
 docker exec "$container" pg_dump -U postgres -d "$target" |
 sed -E '/^\\(un)?restrict[[:space:]]/d'
}
snapshot > "$tmp/before.sql"
# Force a late failure after all 17 sources. psql -1 makes every DDL statement
# part of the same transaction. No file may contain its own COMMIT.
{ cat "$tmp/candidate.sql"; printf "\nDO \$\$ BEGIN RAISE EXCEPTION 'ETERNYX_SYNTHETIC_LATE_ABORT'; END \$\$;\n"; } > "$tmp/abort.sql"
if db --single-transaction -f - < "$tmp/abort.sql" > "$tmp/abort.log" 2>&1; then
 echo "ERROR: intentional late abort unexpectedly succeeded"; exit 1
fi
grep -q 'ETERNYX_SYNTHETIC_LATE_ABORT' "$tmp/abort.log"
snapshot > "$tmp/after-abort.sql"
cmp "$tmp/before.sql" "$tmp/after-abort.sql"
echo "PASS: all 17 sources rolled back including identity, ACL, CBT, LMS and billing foundation"
db --single-transaction -f - < "$tmp/candidate.sql"
db < scripts/sql/education-hosted-db-metadata.sql | python3 -c 'import json,sys; x=json.load(sys.stdin); assert len(x["checks"])==31 and all(v is True for v in x["checks"].values()); print("PASS: atomic upgrade protected metadata")'
db < tests/sql/education-db-production-composed-boundaries.sql
db < tests/sql/education-db-full-journey.sql
db < tests/sql/education-db-production-composed-preservation.sql
db < tests/sql/education-db-production-restored-access.sql
echo "PASS: exact atomic candidate committed on restored synthetic database and authorization verified"
