#!/usr/bin/env bash
# Synthetic CI only. No network destinations, external credentials or live backup operations.
set -euo pipefail
container=education-prod-composed-ci
case "${1:-}" in
 pre) target=education_restore_before ;;
 post) target=education_restore_after ;;
 *) echo "Expected pre or post recovery phase" >&2; exit 1 ;;
esac
[[ "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$container")" == none ]]
db() { docker exec -i "$container" psql -X -qAt -U postgres -d "$1" -v ON_ERROR_STOP=1; }
# Require known synthetic fixture markers before creating a dump.
[[ "$(db postgres <<'SQL'
SELECT CASE WHEN to_regclass('public.education_ci_upgrade_baseline') IS NOT NULL AND to_regclass('public.education_ci_billing_baseline') IS NOT NULL THEN 'synthetic' ELSE 'blocked' END;
SQL
)" == synthetic ]]
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
# This custom archive stays on the ephemeral runner and is never uploaded.
docker exec "$container" pg_dump -U postgres -d postgres --format=custom > "$tmp/backup.dump"
test -s "$tmp/backup.dump"
docker exec "$container" createdb -U postgres --template=template0 "$target"
docker exec -i "$container" pg_restore -U postgres -d "$target" --exit-on-error --single-transaction < "$tmp/backup.dump"
# Compare logical rows for every public/auth ordinary table, including all
# synthetic identities, records, grants tables, billing and fixture receipts.
fingerprint() {
 db "$1" <<'SQL'
SELECT format('SELECT %L || %L || count(*)::text || %L || coalesce(md5(string_agg(to_jsonb(t)::text,chr(10) ORDER BY to_jsonb(t)::text COLLATE "C")),md5('''')) FROM %I.%I t;',n.nspname||'.'||c.relname,':',':',n.nspname,c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('public','auth') AND c.relkind='r'
ORDER BY n.nspname,c.relname;
\gexec
SQL
}
fingerprint postgres > "$tmp/source.rows"
fingerprint "$target" > "$tmp/restored.rows"
test -s "$tmp/source.rows"
cmp "$tmp/source.rows" "$tmp/restored.rows"
# Schema-only dump comparison includes definitions, RLS, policies, grants,
# functions, triggers, constraints and indexes. Ignore per-dump random psql
# restrict keys, not ACLs/ownership or object definitions.
schema() {
 docker exec "$container" pg_dump -U postgres -d "$1" --schema-only |
 sed -E '/^\\(un)?restrict[[:space:]]/d'
}
schema postgres > "$tmp/source.schema"
schema "$target" > "$tmp/restored.schema"
cmp "$tmp/source.schema" "$tmp/restored.schema"
if [[ "$1" == post ]]; then
 db "$target" < scripts/sql/education-hosted-db-metadata.sql |
 python3 -c 'import json,sys; x=json.load(sys.stdin); assert len(x["checks"])==31 and all(v is True for v in x["checks"].values()); print("PASS: restored protected metadata")'
 db "$target" < tests/sql/education-db-production-composed-preservation.sql
 db "$target" < tests/sql/education-db-production-restored-access.sql
fi
echo "PASS: $1 synthetic logical archive restored; row fingerprints and schema identical"
