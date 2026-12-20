#!/usr/bin/env node
/**
 * Generates the P0-1 + P1 privilege-hardening migration body from a live
 * catalog diff between production and staging.
 *
 * This script NEVER writes to a database. It reads pg_catalog over a psql
 * connection (or accepts pre-captured files for offline/tests) and prints or
 * writes a forward-only SQL migration plus its rollback.
 *
 * Design contract (see docs/CREDIT_RPC_PRIVILEGE_HARDENING.md):
 *   - Credit RPCs and other service-only routines -> service_role only.
 *   - Every other public routine: anon EXECUTE revoked, authenticated and
 *     service_role preserved exactly.
 *   - anon table privileges revoked; authenticated left intact.
 *   - Three routines retained for anon: is_admin, get_current_user_role,
 *     visitor_presence (justified individually).
 *
 * Usage:
 *   node scripts/privilege-hardening-generate-migration.mjs --from-catalog \
 *     --out supabase/migrations/20261215000000_credit_rpc_and_privilege_hardening.sql
 *   node scripts/privilege-hardening-generate-migration.mjs --check  # verify committed file matches
 *
 * --from-catalog requires PG* env vars for both databases (READ-ONLY queries).
 * --check re-derives the expected name lists from committed manifests and
 * confirms the committed migration contains them (used by CI without a DB).
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const MIGRATION_VERSION = "20261215000000";
export const MIGRATION_NAME = "credit_rpc_and_privilege_hardening";
export const MIGRATION_PATH = `supabase/migrations/${MIGRATION_VERSION}_${MIGRATION_NAME}.sql`;
export const MANIFEST_PATH = `docs/security/credit-rpc-privilege-hardening.manifest.json`;

// Private capture table in the Supabase migration-history schema. The forward
// migration records the exact pre-change ACL of every routine/relation it
// touches; the rollback restores those ACLs (grantees, privileges and grant
// options) and drops the table. Kept out of `public` so PostgREST never sees it.
export const ACL_CAPTURE_TABLE = `supabase_migrations.privilege_hardening_acl_${MIGRATION_VERSION}`;

export const RETAINED_ANON = Object.freeze([
  "is_admin",
  "get_current_user_role",
  "visitor_presence",
]);

export const CREDIT_RPCS = Object.freeze([
  "public.grant_tool_credits(uuid,integer,text,text)",
  "public.consume_tool_credits(uuid,text,text)",
  "public.refund_tool_credits(uuid,uuid)",
  "public.get_credit_snapshot(uuid)",
]);

function sqlQuote(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function arrayLiteral(items) {
  return "ARRAY[\n" + items.map((x) => "    " + sqlQuote(x)).join(",\n") + "\n  ]";
}

/** Classify a full catalog snapshot into {credit, serviceOnly, tables, securityInvokerViews}. */
export function classify(snapshot) {
  const {
    functions = [], // {sig, anon, authenticated, definer, isTrigger, isExtension, hasAuthUid, name}
    tables = [], // {name, anonSelect}
    stagingFunctions = {}, // sig -> authenticated bool
    views = [], // {name, reloptions}  (relkind v/m)
  } = snapshot;

  const credit = [];
  const serviceOnly = [];
  const retained = [];
  const seen = new Set();

  for (const fn of functions) {
    if (fn.isExtension) continue;
    if (!fn.anon) continue; // only consider routines anon can currently run
    if (seen.has(fn.sig)) continue;
    seen.add(fn.sig);

    if (RETAINED_ANON.includes(fn.name)) {
      retained.push(fn.sig);
      continue;
    }
    if (CREDIT_RPCS.includes(fn.sig)) {
      credit.push(fn.sig);
      continue;
    }
    if (fn.isTrigger) {
      serviceOnly.push(fn.sig);
      continue;
    }
    // If staging already withholds authenticated, treat as service-only.
    const stagAuthn = stagingFunctions[fn.sig];
    if (typeof stagAuthn === "boolean") {
      (stagAuthn ? void 0 : serviceOnly.push(fn.sig));
      continue;
    }
    // Absent on staging: fall back to whether it reads auth.uid().
    if (fn.hasAuthUid) continue; // likely user-facing; Section C handles anon revoke only
    serviceOnly.push(fn.sig);
  }

  const tablesOut = tables
    .filter((t) => t.anonSelect)
    .map((t) => `public.${t.name}`);

  // Views in public that still run with owner rights (no security_invoker) are
  // cross-tenant read hazards: the caller bypasses the underlying tables' RLS.
  // Staging already sets security_invoker=true on every service_* view, so align
  // production. Only plain views are eligible (WITH options are not supported on
  // materialized views).
  const securityInvokerViews = views
    .filter((v) => v.relkind === "v" && !/security_invoker\s*=\s*true/.test(v.reloptions || ""))
    .map((v) => `public.${v.name}`);

  return { credit, serviceOnly, retained, tables: tablesOut, securityInvokerViews };
}

/** Render the full forward migration text. */
export function renderMigration({ credit, serviceOnly, tables, securityInvokerViews = [] }) {
  // Section B must never duplicate Section A's credit RPCs.
  const creditSet = new Set(credit);
  const serviceOnlyB = serviceOnly.filter((sig) => !creditSet.has(sig));
  return `-- P0-1 + P1 privilege hardening: remove anonymous/over-broad EXECUTE and table
-- privileges so production matches the hardened staging posture.
--
-- Generated by scripts/privilege-hardening-generate-migration.mjs from a
-- read-only catalog diff of production vs staging. Do not hand-edit the arrays;
-- regenerate. Evidence: docs/CREDIT_RPC_PRIVILEGE_HARDENING.md
--
-- SAFETY: every statement is guarded by to_regprocedure/to_regclass, so the
-- migration is idempotent and a no-op for objects absent from a given database.
-- It changes privileges only, and sets one view reloption (security_invoker).
-- To make the rollback exact it also creates ONE private capture table in the
-- supabase_migrations schema (never in public, never exposed to API roles),
-- records the pre-change ACL/reloptions of each object it touches, and the
-- rollback drops it after restoring. No application data is created, dropped
-- or rewritten.
--
-- Deliberately retained for anon (individually justified, see doc):
--   is_admin / get_current_user_role / visitor_presence

BEGIN;

-- Exact-rollback ACL capture (see rollback file). ON CONFLICT DO NOTHING keeps
-- the FIRST pre-migration state across idempotent re-applies.
CREATE TABLE IF NOT EXISTS ${ACL_CAPTURE_TABLE} (
  obj_kind text NOT NULL CHECK (obj_kind IN ('function','relation')),
  obj_key text NOT NULL,
  acl aclitem[],
  reloptions text[],
  captured_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (obj_kind, obj_key)
);
REVOKE ALL ON TABLE ${ACL_CAPTURE_TABLE} FROM PUBLIC, anon, authenticated;

-- Section A (P0-1): credit/money RPCs -> service_role only
DO $do$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ${arrayLiteral(credit)} LOOP
    IF to_regprocedure(r) IS NOT NULL THEN
      INSERT INTO ${ACL_CAPTURE_TABLE} (obj_kind, obj_key, acl)
      SELECT 'function', format('%I.%I(%s)', n.nspname, p.proname, replace(oidvectortypes(p.proargtypes), ', ', ',')), p.proacl
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE p.oid = to_regprocedure(r)
      ON CONFLICT (obj_kind, obj_key) DO NOTHING;
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r);
    END IF;
  END LOOP;
END
$do$;

-- Section B (P1): service-only routines -> service_role only (${serviceOnlyB.length})
DO $do$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ${arrayLiteral(serviceOnlyB)} LOOP
    IF to_regprocedure(r) IS NOT NULL THEN
      INSERT INTO ${ACL_CAPTURE_TABLE} (obj_kind, obj_key, acl)
      SELECT 'function', format('%I.%I(%s)', n.nspname, p.proname, replace(oidvectortypes(p.proargtypes), ', ', ',')), p.proacl
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE p.oid = to_regprocedure(r)
      ON CONFLICT (obj_kind, obj_key) DO NOTHING;
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r);
    END IF;
  END LOOP;
END
$do$;

-- Section C (P1): revoke anonymous EXECUTE from every other public routine,
-- preserving whatever authenticated/service_role access already existed.
DO $do$
DECLARE r record; had_auth boolean; had_svc boolean;
BEGIN
  FOR r IN
    SELECT p.oid AS oid, p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname NOT IN ('is_admin','get_current_user_role','visitor_presence')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
  LOOP
    INSERT INTO ${ACL_CAPTURE_TABLE} (obj_kind, obj_key, acl)
    SELECT 'function', format('%I.%I(%s)', n.nspname, p.proname, replace(oidvectortypes(p.proargtypes), ', ', ',')), p.proacl
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE p.oid = r.oid
    ON CONFLICT (obj_kind, obj_key) DO NOTHING;
    had_auth := has_function_privilege('authenticated', r.oid, 'EXECUTE');
    had_svc  := has_function_privilege('service_role',  r.oid, 'EXECUTE');
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', r.sig);
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', r.sig);
    IF had_auth THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig); END IF;
    IF had_svc  THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',  r.sig); END IF;
  END LOOP;
END
$do$;

-- Section D (P1): revoke anonymous table privileges (${tables.length} tables)
DO $do$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ${arrayLiteral(tables)} LOOP
    IF to_regclass(t) IS NOT NULL THEN
      INSERT INTO ${ACL_CAPTURE_TABLE} (obj_kind, obj_key, acl, reloptions)
      SELECT 'relation', format('%I.%I', n.nspname, c.relname), c.relacl, c.reloptions
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.oid = to_regclass(t)
      ON CONFLICT (obj_kind, obj_key) DO NOTHING;
      EXECUTE format('REVOKE ALL ON TABLE %s FROM anon', t);
    END IF;
  END LOOP;
END
$do$;

-- Section E (P1): make owner-rights views run with the caller's privileges.
-- Owner-rights views evaluate with the view owner's rights, so the underlying
-- table RLS is NOT applied and an authenticated caller could read other tenants'
-- rows. security_invoker makes the view run as the caller, so RLS applies.
-- Idempotent: setting the option when it is already true is a no-op.
DO $do$
DECLARE v text;
BEGIN
  FOREACH v IN ARRAY ${arrayLiteral(securityInvokerViews)} LOOP
    IF to_regclass(v) IS NOT NULL
       AND (SELECT relkind FROM pg_class WHERE oid = to_regclass(v)) = 'v' THEN
      EXECUTE format('ALTER VIEW %s SET (security_invoker = true)', v);
    END IF;
  END LOOP;
END
$do$;

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('${MIGRATION_VERSION}', '${MIGRATION_NAME}')
ON CONFLICT (version) DO NOTHING;

COMMIT;
`;
}

/** Read a live catalog into the snapshot shape. READ-ONLY queries only. */
export function readCatalog(env) {
  const psql = (ref, sql) =>
    execFileSync(
      "psql",
      ["-At", "-F", "|", "-c", sql],
      {
        env: {
          ...process.env,
          PGHOST: "aws-1-us-east-1.pooler.supabase.com",
          PGPORT: "5432",
          PGUSER: `postgres.${ref}`,
          PGPASSWORD: env.SUPABASE_DB_PASSWORD,
          PGDATABASE: "postgres",
          PGSSLMODE: "require",
        },
        encoding: "utf8",
      },
    )
      .trim()
      .split("\n")
      .filter(Boolean);

  const PROD = env.PROD_REF;
  const STAGING = env.STAGING_REF;

  // Build schema-qualified signatures from the canonical *type* list.
  // regprocedure::text drops the schema when it is on search_path, and
  // pg_get_function_identity_arguments embeds parameter names; oidvectortypes
  // yields only the argument types, so overloads stay distinct and the format
  // matches the manifest (whitespace normalized in JS below).
  const fnRows = psql(
    PROD,
    `select n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')',
            p.proname,
            p.prosecdef,
            has_function_privilege('anon',p.oid,'EXECUTE'),
            has_function_privilege('authenticated',p.oid,'EXECUTE'),
            (p.prosrc ilike '%auth.uid()%'),
            exists(select 1 from pg_trigger t where t.tgfoid=p.oid),
            exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public'
     order by 1;`,
  );
  const stagingRows = psql(
    STAGING,
    `select n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')',
            has_function_privilege('authenticated',p.oid,'EXECUTE')
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public';`,
  );
  // Include tables, partitioned tables, views and materialized views. An
  // anon-readable view exposes data just like a table (and owner-rights views
  // can bypass underlying RLS), so every read path must be covered. Foreign
  // tables are excluded: none exist in public and they need a server mapping.
  const tableRows = psql(
    PROD,
    `select c.relname,
            (has_table_privilege('anon',c.oid,'SELECT')
             or has_table_privilege('anon',c.oid,'INSERT')
             or has_table_privilege('anon',c.oid,'UPDATE')
             or has_table_privilege('anon',c.oid,'DELETE'))
     from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relkind in ('r','p','v','m')
     order by 1;`,
  );
  // Every plain view, with its reloptions, so owner-rights views can be flagged.
  const viewRows = psql(
    PROD,
    `select c.relname, c.relkind, coalesce(array_to_string(c.reloptions,','),'')
     from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relkind in ('v','m')
     order by 1;`,
  );

  // oidvectortypes renders "uuid, integer, text"; canonicalize to "uuid,integer,text".
  const normalizeSig = (s) => s.replace(/\s*,\s*/g, ",").replace(/\s+/g, " ").trim();

  const functions = fnRows.map((line) => {
    const [rawSig, name, definer, anon, authn, uid, trig, ext] = line.split("|");
    const sig = normalizeSig(rawSig);
    return {
      sig, name,
      definer: definer === "t",
      anon: anon === "t",
      authenticated: authn === "t",
      hasAuthUid: uid === "t",
      isTrigger: trig === "t",
      isExtension: ext === "t",
    };
  });
  const stagingFunctions = Object.fromEntries(
    stagingRows.map((l) => {
      const [rawSig, authn] = l.split("|");
      return [normalizeSig(rawSig), authn === "t"];
    }),
  );
  const tables = tableRows.map((l) => {
    const [name, sel] = l.split("|");
    return { name, anonSelect: sel === "t" };
  });
  const views = viewRows.map((l) => {
    const [name, relkind, reloptions] = l.split("|");
    return { name, relkind, reloptions };
  });

  return { functions, stagingFunctions, tables, views };
}

function main(argv) {
  const has = (f) => argv.includes(f);
  if (has("--check")) {
    const man = JSON.parse(readFileSync(resolve(ROOT, MANIFEST_PATH), "utf8"));
    const mig = readFileSync(resolve(ROOT, MIGRATION_PATH), "utf8");
    let ok = true;
    for (const sig of man.credit) if (!mig.includes(sig)) { ok = false; console.error("missing credit:", sig); }
    for (const sig of man.serviceOnly) if (!mig.includes(sig)) { ok = false; console.error("missing service-only:", sig); }
    for (const tbl of man.tables) if (!mig.includes(tbl)) { ok = false; console.error("missing table:", tbl); }
    for (const v of man.securityInvokerViews || []) if (!mig.includes(v)) { ok = false; console.error("missing view:", v); }
    if (!ok) { console.error("Manifest/migration mismatch"); process.exit(1); }
    console.log(`Manifest OK: ${man.credit.length} credit, ${man.serviceOnly.length} service-only, ${man.tables.length} relations, ${(man.securityInvokerViews||[]).length} views`);
    return;
  }
  if (has("--from-catalog")) {
    const snapshot = readCatalog(process.env);
    const classified = classify(snapshot);
    const env = process.env;
    const prodRef = env.PROD_REF;
    const stagingRef = env.STAGING_REF;
    const sql = renderMigration(classified);
    const outIdx = argv.indexOf("--out");
    const target = outIdx >= 0 ? argv[outIdx + 1] : MIGRATION_PATH;
    writeFileSync(resolve(ROOT, target), sql);
    writeFileSync(
      resolve(ROOT, MANIFEST_PATH),
      JSON.stringify(
        {
          generatedFrom: { prod: prodRef, staging: stagingRef, at: new Date().toISOString() },
          version: MIGRATION_VERSION,
          credit: classified.credit,
          serviceOnly: classified.serviceOnly,
          tables: classified.tables,
          securityInvokerViews: classified.securityInvokerViews,
          retainedAnon: RETAINED_ANON,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      `Wrote ${target}: ${classified.credit.length} credit, ${classified.serviceOnly.length} service-only, ${classified.tables.length} relations, ${classified.securityInvokerViews.length} views`,
    );
    return;
  }
  console.error("Use --from-catalog or --check");
  process.exit(2);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2));
}
