// Normalize a schema-only pg_dump baseline so it can be replayed onto a
// disposable PostgreSQL instance whose "public" schema already exists.
//
// The committed baseline (supabase/migrations/20261213130000_baseline_current_prod_schema.sql)
// is a faithful `pg_dump --schema-only` artifact from production. Real pg_dump
// emits a bare `CREATE SCHEMA public;`, which fails on any database where the
// schema already exists — including a fresh PostgreSQL cluster and real
// Supabase, where "public" is created by the platform before migrations run.
//
// This harness-only transform adds `IF NOT EXISTS` to top-level schema
// creation statements so the dump replays cleanly. It does not alter the
// authoritative migration file and does not change any table, function,
// policy or privilege semantics.
//
// Usage:
//   node scripts/migration-baseline-normalize.mjs <baseline.sql>   # print SQL
//   node scripts/migration-baseline-normalize.mjs <baseline.sql> --write <out>

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SCHEMA_CREATE = /^CREATE SCHEMA\s+(?!"?IF\s+NOT\s+EXISTS"?)([^;\n]+?)\s*;/gim;

export function normalizeBaseline(sql) {
  return sql.replace(SCHEMA_CREATE, (match, name) => `CREATE SCHEMA IF NOT EXISTS ${name.trim()};`);
}

export function countUnguardedSchemaCreates(sql) {
  const matches = sql.match(SCHEMA_CREATE);
  return matches ? matches.length : 0;
}

function main(argv) {
  const input = argv[0];
  if (!input) {
    process.stderr.write("usage: node scripts/migration-baseline-normalize.mjs <baseline.sql> [--write <out>]\n");
    process.exit(2);
  }
  const normalized = normalizeBaseline(readFileSync(input, "utf8"));
  const writeIndex = argv.indexOf("--write");
  if (writeIndex !== -1 && argv[writeIndex + 1]) {
    writeFileSync(argv[writeIndex + 1], normalized);
    process.stderr.write(`wrote normalized baseline to ${argv[writeIndex + 1]}\n`);
  } else {
    process.stdout.write(normalized);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
