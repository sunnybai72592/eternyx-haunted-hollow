# Database migrations

## Current state (2026-12-13)

Production (`wcncuarekaofmfurbtbh`) is recorded in
`supabase_migrations.schema_migrations` as a **single baseline**:

| version | name |
|---|---|
| `20261213130000` | `baseline_current_prod_schema` |

`supabase/migrations/20261213130000_baseline_current_prod_schema.sql` is a
`pg_dump --schema-only` snapshot of the live production schema. Replaying it on
an empty Supabase project reproduces the current prod schema: tables, RLS,
policies, functions, triggers, grants, comments, and the custom roles
(`eternyx_labs_*`, `services_staging_auditor`) those objects depend on.

## Why it is a baseline and not a replay of the file history

The database was originally provisioned out-of-band and was never built by
replaying the 115 older files in `supabase/migrations/`. An audit on 2026-12-13
found the three histories mutually inconsistent:

- **Repo files:** 115 files, including 11 duplicate version prefixes.
- **Prod history:** 30 rows, versions rewritten, 12 with blank/UUID names.
- **Staging history:** 96 rows, rewritten timestamps, many `*_staging` phases
  that are not repo files.

Object spot-checks confirmed the files are not a faithful record of either DB
(e.g. `bug_reports` / `pentest_*` existed in prod only; `ai_generation_jobs`
was referenced by a file but existed in neither database). Recording those files
as "applied" would have written history for migrations that never ran, so prod
history was reset to the single baseline instead.

## The older files are kept, but not replayed

The 115 pre-baseline files remain in `supabase/migrations/` because ~78 test
files plus a few `src/` and `scripts/` modules assert on their contents by exact
path. They are **superseded by the baseline** and are not applied anywhere.

## `supabase db push` is not supported here

Because `supabase/migrations/` contains the baseline *and* the legacy files
(including duplicate version prefixes), `db push` / `db diff` / `db reset` are
not reliable and must not be used against these projects.

To change the production schema:

1. Write a **new** timestamped migration file in `supabase/migrations/` with a
   version greater than `20261213130000` and a unique prefix.
2. Apply it to prod explicitly (reviewed SQL, in a transaction), then record it:

   ```sql
   insert into supabase_migrations.schema_migrations (version, name)
   values ('<version>', '<name>');
   ```

3. Verify the live schema and commit the file.

## Follow-up (to fully restore `db push`)

Making `db push` work requires decoupling the tests from migration file paths:
move the 115 legacy files out of `supabase/migrations/`, point the ~78 tests and
the `src/`/`scripts/` references at the new location (or an in-repo fixture),
and de-duplicate the 11 colliding version prefixes. That is a separate,
test-heavy refactor and was intentionally out of scope for this reconciliation.
