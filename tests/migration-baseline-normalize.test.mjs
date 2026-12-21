import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { normalizeBaseline, countUnguardedSchemaCreates } from "../scripts/migration-baseline-normalize.mjs";

const BASELINE = "supabase/migrations/20261213130000_baseline_current_prod_schema.sql";
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("baseline carries the real pg_dump CREATE SCHEMA public artifact", async () => {
  const sql = await read(BASELINE);
  assert.equal(countUnguardedSchemaCreates(sql), 6);
  assert.match(sql, /^CREATE SCHEMA public;$/m);
});

test("normalization guards every top-level CREATE SCHEMA", async () => {
  const sql = await read(BASELINE);
  const normalized = normalizeBaseline(sql);
  assert.equal(countUnguardedSchemaCreates(normalized), 0);
  assert.match(normalized, /^CREATE SCHEMA IF NOT EXISTS public;$/m);
  assert.match(normalized, /^CREATE SCHEMA IF NOT EXISTS eternyx_private;$/m);
});

test("normalization is idempotent and leaves unrelated DDL untouched", async () => {
  const sql = await read(BASELINE);
  const once = normalizeBaseline(sql);
  assert.equal(normalizeBaseline(once), once);
  assert.equal(once.length - sql.length, 6 * " IF NOT EXISTS".length);
  assert.equal((once.match(/CREATE SCHEMA IF NOT EXISTS/g) || []).length, 6);
});

test("normalization does not touch schema-qualified object DDL", () => {
  const sql = [
    "CREATE SCHEMA public;",
    "CREATE TABLE public.t (id int);",
    "CREATE SCHEMA eternyx_private;",
    "CREATE FUNCTION public.f() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;",
  ].join("\n");
  const out = normalizeBaseline(sql);
  assert.match(out, /CREATE SCHEMA IF NOT EXISTS public;/);
  assert.match(out, /CREATE SCHEMA IF NOT EXISTS eternyx_private;/);
  assert.match(out, /CREATE TABLE public\.t \(id int\);/);
  assert.match(out, /CREATE FUNCTION public\.f\(\)/);
});
