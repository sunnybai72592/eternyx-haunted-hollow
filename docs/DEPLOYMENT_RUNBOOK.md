# ETERNYX Deployment Runbook — Environment Isolation

Permanent, repeatable production reliability. Both Cloudflare Workers are built
and deployed by **Cloudflare Workers Builds** (the GitHub App), triggered on push
to `main`. The committed Wrangler files are the build/deploy inputs, but the
authoritative build/deploy commands and environment variables live in the
Cloudflare build-worker configuration and are changed via the Cloudflare API or
dashboard — **not** by editing the repo.

## Authoritative target state

| Worker | Build command | Deploy command | Supabase backend env |
| --- | --- | --- | --- |
| `eternyx-haunted-hollow` (production) | `npm run build:production` | `npx --yes wrangler@4.168.0 deploy --config wrangler.preview.jsonc --name eternyx-haunted-hollow` | `VITE_SUPABASE_PROJECT_ID=wcncuarekaofmfurbtbh`, `VITE_SUPABASE_URL=https://wcncuarekaofmfurbtbh.supabase.co`, `VITE_SUPABASE_PUBLISHABLE_KEY=<prod public key>` |
| `eternyx-staging` (staging) | `npm run build:staging` | `npx --yes wrangler@4.168.0 deploy --config wrangler.staging.jsonc` | `VITE_SUPABASE_PROJECT_ID=mhodwvypfbxafamkrgsk`, `VITE_SUPABASE_URL=https://mhodwvypfbxafamkrgsk.supabase.co`, `VITE_SUPABASE_PUBLISHABLE_KEY=<staging public key>`, `VITE_AI_CHAT_BROWSER_STREAM_PILOT=true` |

Build-time guards already fail closed: `build:production` refuses any non-prod
project/URL or a non-public key; `build:staging` refuses any non-staging project
and requires an `sb_publishable_…` key. So a wrong-backend *artifact* cannot be
produced even if a dashboard value drifts.

## Dependency lockfiles: keep `bun.lockb` in sync

Cloudflare Workers Builds installs with **`bun install --frozen-lockfile`**,
against the committed `bun.lockb`. This repo also keeps `package-lock.json` for
npm/CI, so **any dependency change must update both lockfiles**. If `package.json`
changes without `bun.lockb`, the production build fails at install with
`error: lockfile had changes, but lockfile is frozen` before any compile step
(this happened to build `afe90873` for commit `60c88e9b`, and was fixed by
regenerating `bun.lockb` and pushing `cebfc3c5`, which built successfully as
`cb9542e8`).

```bash
# after editing package.json
npm install                 # updates package-lock.json
bun install                 # updates bun.lockb (do NOT omit)
bun install --frozen-lockfile   # verify CI's exact install path succeeds
```


## How to inspect the current config (read-only)

```bash
export CLOUDFLARE_API_TOKEN="<token>"
ACC=984d4407960c305e4c745edd1d286570
# production build worker (script_tag eb5777e686714667a9cb1770c4303032)
curl -s "https://api.cloudflare.com/client/v4/accounts/$ACC/builds/workers/eb5777e686714667a9cb1770c4303032" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" | jq '.result.production_settings'
# staging build worker (script_tag 908fb8de4b8c4bd6a268c53674ca59b4)
curl -s "https://api.cloudflare.com/client/v4/accounts/$ACC/builds/workers/908fb8de4b8c4bd6a268c53674ca59b4" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" | jq '.result.production_settings'
```

## How to fix a drifted production build worker

```bash
export CLOUDFLARE_API_TOKEN="<token>"
ACC=984d4407960c305e4c745edd1d286570
cat > /tmp/prod-build.json <<JSON
{ "production_settings": {
    "build_command": "npm run build:production",
    "deploy_command": "npx --yes wrangler@4.168.0 deploy --config wrangler.preview.jsonc --name eternyx-haunted-hollow",
    "root_directory": "/",
    "build_caching_enabled": true,
    "path_includes": ["*"],
    "path_excludes": [],
    "build_token_uuid": "46eacd7d-b9ee-4c2c-82ae-6fae9ba44044",
    "environment_variables": {
      "VITE_SUPABASE_PROJECT_ID":  { "value": "wcncuarekaofmfurbtbh", "is_secret": false },
      "VITE_SUPABASE_URL":         { "value": "https://wcncuarekaofmfurbtbh.supabase.co", "is_secret": false },
      "VITE_SUPABASE_PUBLISHABLE_KEY": { "value": "<prod public key>", "is_secret": false }
    }
} }
JSON
curl -s -X PATCH "https://api.cloudflare.com/client/v4/accounts/$ACC/builds/workers/eb5777e686714667a9cb1770c4303032" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  --data @/tmp/prod-build.json | jq '.result.production_settings'
rm -f /tmp/prod-build.json
```

Important: build env vars are **snapshotted when a build is queued**. A build
already queued before a config change keeps the old env; push a new commit (or
wait for the next push) after changing config.

### Dashboard equivalent

Cloudflare dashboard → account `984d4407960c305e4c745edd1d286570` → Workers & Pages →
`eternyx-haunted-hollow` → Settings → Builds → *Build configuration* (production
environment). Set *Build command* to `npm run build:production` and *Deploy
command* to the deploy command above, then set the three `VITE_SUPABASE_*`
environment variables to the production values. The staging worker is configured
the same way with `build:staging`, `wrangler.staging.jsonc`, and staging values.

## Verification gate (run after any deploy)

`scripts/release-environment-gate.mjs` enforces that each origin serves **its own**
Supabase backend and the **expected commit**, and that the CSP and security
headers are valid. It exits non-zero on any violation, so a release pipeline can
block promotion.

```bash
# production must serve prod backend + expected commit
node scripts/release-environment-gate.mjs \
  --base https://eternyx-haunted-hollow.naimatullahofficial01.workers.dev \
  --environment production --sha <deployed-40-hex-sha>
# staging must serve staging backend
node scripts/release-environment-gate.mjs \
  --base https://eternyx-staging.naimatullahofficial01.workers.dev \
  --environment staging --sha <deployed-40-hex-sha>
```

Both commands exit `0` only when all checks pass. A negative control (point
`--environment production` at the staging origin) must exit `1`.

## Rollback

```bash
export CLOUDFLARE_API_TOKEN="<token>"
npx --yes wrangler@4.168.0 deployments list --name eternyx-haunted-hollow   # find a prior version
npx --yes wrangler@4.168.0 rollback --name eternyx-haunted-hollow           # or pin a version id
```

## Database migrations (staging first, never `supabase db push`)

Apply in a transaction and record it in `supabase_migrations.schema_migrations`:

```bash
PGPASSWORD="$SUPABASE_DB_PASSWORD" PGHOST=aws-1-us-east-1.pooler.supabase.com PGPORT=5432 \
PGUSER=postgres.mhodwvypfbxafamkrgsk PGDATABASE=postgres PGSSLMODE=require \
psql -v ON_ERROR_STOP=1 --single-transaction <<SQL
\i supabase/migrations/20261214000000_my_credit_ledger_rpc.sql
INSERT INTO supabase_migrations.schema_migrations(version) VALUES ('20261214000000')
  ON CONFLICT (version) DO NOTHING;
SQL
```

`20261214000000_my_credit_ledger_rpc.sql` — staging applied and verified.
`20261124191500_retire_disable_rls_and_secure_security_logs.sql` — **guarded and
staging applied**. Every `security_logs` statement is wrapped in a
`to_regclass('public.security_logs')` block, so it is a safe no-op where the
table is absent (staging) and full hardening where it exists (prod-shaped). It
was rehearsed on a real Postgres engine (staging-shape no-op + prod-shape
hardening, both idempotent) and applied to staging in one transaction, recorded
as version `20261124191500`. The disposable PG17 workflow asserts both shapes.

Both pending migrations are now staging-verified. **Production apply of either
migration still requires explicit owner approval; never `supabase db push`.**

### Outstanding: `security-event-ingest` needs `security_logs` on staging

The edge function inserts into `public.security_logs` (`severity` uses the
`public.log_severity` enum). Staging has neither (read-only preflight confirmed
both absent). To deploy and functionally test it on staging, `security_logs`
must first be provisioned from the exact prod DDL (baseline
`supabase/migrations/20261213130000_baseline_current_prod_schema.sql`, line
`CREATE TABLE public.security_logs`), including the `log_severity` enum. This is
additive and needs owner approval before it is applied to shared staging.
