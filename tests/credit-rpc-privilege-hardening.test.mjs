// Security regression tests for the P0-1 credit-RPC and P1 privilege hardening.
//
// These run with `node --test` and need NO database: they statically inspect the
// committed migration, its rollback, the manifest and the Edge Function sources
// to prove the security invariants hold and legitimate workflows are preserved.
//
// The real privilege state is exercised by the disposable PostgreSQL 17 replay
// (docs/sql/eternyx/migrations-phase02-privilege-hardening-acceptance.sql).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATION = resolve(ROOT, "supabase/migrations/20261215000000_credit_rpc_and_privilege_hardening.sql");
const ROLLBACK = resolve(ROOT, "supabase/migrations_rollback/20261215000000_credit_rpc_and_privilege_hardening_rollback.sql");
const MANIFEST = resolve(ROOT, "docs/security/credit-rpc-privilege-hardening.manifest.json");
const ACCEPTANCE = resolve(ROOT, "docs/sql/eternyx/migrations-phase02-privilege-hardening-acceptance.sql");

const CREDIT_SIGS = [
  "public.grant_tool_credits(uuid,integer,text,text)",
  "public.consume_tool_credits(uuid,text,text)",
  "public.refund_tool_credits(uuid,uuid)",
  "public.get_credit_snapshot(uuid)",
];
const RETAINED = ["is_admin", "get_current_user_role", "visitor_presence"];
const VIEWS = [
  "public.service_admin_amendment_queue",
  "public.service_customer_amendment_queue",
  "public.service_request_journal",
];

function readAll(p) {
  assert.ok(existsSync(p), `missing file: ${p}`);
  return readFileSync(p, "utf8");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

test("migration file exists and is a single transaction", () => {
  const sql = readAll(MIGRATION);
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /^\s*COMMIT;/m);
  // Exactly one top-level BEGIN/COMMIT pair (DO blocks add their own BEGIN).
  const doBlocks = (sql.match(/^DO \$do\$/gm) || []).length;
  assert.equal(doBlocks, 5, "expected five DO blocks (A credit, B service-only, C anon, D relations, E views)");
});

test("all four credit RPCs are revoked from anon and authenticated and granted to service_role", () => {
  const sql = readAll(MIGRATION);
  for (const sig of CREDIT_SIGS) {
    assert.ok(sql.includes(sig), `credit RPC missing from migration: ${sig}`);
  }
  // Section A semantics: REVOKE ALL FROM PUBLIC, anon, authenticated then GRANT service_role.
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated[\s\S]*?GRANT EXECUTE ON FUNCTION %s TO service_role/,
    "migration must revoke anon/authenticated then grant service_role",
  );
});

test("migration never grants the credit RPCs to anon or authenticated", () => {
  const sql = readAll(MIGRATION);
  for (const sig of CREDIT_SIGS) {
    const escaped = escapeRegExp(sig);
    const bad = new RegExp(`GRANT[^;]*ON FUNCTION\\s+${escaped}[^;]*TO[^;]*\\b(anon|authenticated)\\b`, "i");
    assert.ok(!bad.test(sql), `migration must not grant ${sig} to anon/authenticated`);
  }
});

test("Section C preserves authenticated/service_role while revoking anon", () => {
  const sql = readAll(MIGRATION);
  assert.match(sql, /had_auth\s*:=\s*has_function_privilege\('authenticated'/);
  assert.match(sql, /had_svc\s*:=\s*has_function_privilege\('service_role'/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION %s TO authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION %s TO service_role/);
});

test("the three retained anon routines are excluded from the anon revoke", () => {
  const sql = readAll(MIGRATION);
  assert.match(sql, /p\.proname NOT IN \('is_admin','get_current_user_role','visitor_presence'\)/);
});

test("migration only changes privileges (no CREATE/DROP/ALTER TABLE/INSERT data)", () => {
  // Strip comments, then look for forbidden DDL/DML.
  const sql = readAll(MIGRATION)
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ");
  const forbidden = [
    // The ONLY table this migration may create is the private ACL capture
    // table in supabase_migrations (never in public or any app schema).
    /\bCREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\s+supabase_migrations\.privilege_hardening_acl_20261215000000\b)/i,
    /\bDROP\s+(TABLE|FUNCTION|POLICY)\b/i,
    /\bALTER\s+TABLE\b/i,
    /\bTRUNCATE\b/i,
    /\bDELETE\s+FROM\b/i,
    /\bUPDATE\s+public\./i,
    /INSERT\s+INTO\s+public\./i,
  ];
  for (const re of forbidden) {
    assert.ok(!re.test(sql), `migration must not contain ${re}`);
  }
  // Exactly one CREATE TABLE: the private ACL capture table.
  const creates = [...sql.matchAll(/\bCREATE\s+TABLE\b/gi)];
  assert.equal(creates.length, 1, "only the ACL capture table may be created");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS supabase_migrations\.privilege_hardening_acl_20261215000000/);
  // Allowed: capture-table DML and the migration-record INSERT, never app tables.
  assert.match(sql, /INSERT INTO supabase_migrations\.privilege_hardening_acl_20261215000000/);
  assert.match(sql, /INSERT INTO supabase_migrations\.schema_migrations/);
  // The only ALTER is the view reloption change (Section E), never ALTER TABLE.
  const alters = [...sql.matchAll(/\bALTER\s+\w+/gi)].map((m) => m[0].toUpperCase());
  assert.deepEqual(alteredKinds(alters), ["ALTER VIEW"], "the only ALTER must be on views");
});

function alteredKinds(list) {
  return [...new Set(list)];
}

test("manifest matches the migration and is internally consistent", () => {
  const man = JSON.parse(readAll(MANIFEST));
  const sql = readAll(MIGRATION);
  assert.equal(man.version, "20261215000000");
  assert.deepEqual([...man.credit].sort(), [...CREDIT_SIGS].sort());
  assert.deepEqual([...man.retainedAnon].sort(), [...RETAINED].sort());

  // No duplicates across credit + serviceOnly.
  const all = [...man.credit, ...man.serviceOnly];
  assert.equal(new Set(all).size, all.length, "credit + serviceOnly must be unique");

  for (const sig of man.credit) assert.ok(sql.includes(sig), `manifest credit ${sig} not in migration`);
  for (const sig of man.serviceOnly) assert.ok(sql.includes(sig), `manifest service-only ${sig} not in migration`);
  for (const tbl of man.tables) assert.ok(sql.includes(tbl), `manifest table ${tbl} not in migration`);
  for (const v of man.securityInvokerViews || []) assert.ok(sql.includes(v), `manifest view ${v} not in migration`);
});

test("function signatures in the manifest are schema-qualified and type-only", () => {
  const man = JSON.parse(readAll(MANIFEST));
  const fnSig = /^public\.[a-z0-9_]+\([^)]*\)$/;
  for (const sig of [...man.credit, ...man.serviceOnly]) {
    assert.match(sig, fnSig, `signature must be schema-qualified: ${sig}`);
    // No parameter names leak through (they would break classification).
    assert.ok(!/ p_[a-z_]+ /.test(sig), `signature must not embed parameter names: ${sig}`);
    // No whitespace after commas: the canonical normalized form.
    assert.ok(!/,\s/.test(sig), `signature must be normalized (no space after comma): ${sig}`);
  }
});

test("the four credit RPCs are classified only in Section A, never in service-only", () => {
  const man = JSON.parse(readAll(MANIFEST));
  const sql = readAll(MIGRATION);
  assert.equal(man.credit.length, 4, "exactly four credit RPCs");
  for (const sig of CREDIT_SIGS) {
    assert.ok(man.credit.includes(sig), `${sig} must be in the credit set`);
    assert.ok(!man.serviceOnly.includes(sig), `${sig} must NOT be in the service-only set`);
    // Count occurrences in the migration: Section A only (one line).
    const occurrences = sql.split(sig).length - 1;
    assert.equal(occurrences, 1, `${sig} must appear exactly once (Section A)`);
  }
});

test("no duplicate function entries across credit and service-only", () => {
  const man = JSON.parse(readAll(MANIFEST));
  const all = [...man.credit, ...man.serviceOnly];
  assert.equal(new Set(all).size, all.length, "credit + service-only must be unique");
  assert.equal(new Set(man.serviceOnly).size, man.serviceOnly.length, "service-only entries must be unique");
});

test("manifest credit set does not include any retained anon routine", () => {
  const man = JSON.parse(readAll(MANIFEST));
  for (const name of RETAINED) {
    assert.ok(!man.credit.some((s) => s.startsWith(`public.${name}(`)), `${name} must not be in credit set`);
    assert.ok(!man.serviceOnly.some((s) => s.startsWith(`public.${name}(`)), `${name} must not be in service-only set`);
  }
});

test("rollback restores anon grants and removes the migration record", () => {
  const sql = readAll(ROLLBACK);
  assert.match(sql, /GRANT ALL ON FUNCTION %s TO anon, authenticated, service_role/);
  assert.match(sql, /GRANT ALL ON TABLE %s TO anon/);
  assert.match(sql, /DELETE FROM supabase_migrations\.schema_migrations WHERE version = '20261215000000'/);
  for (const sig of CREDIT_SIGS) {
    assert.ok(sql.includes(sig), `rollback must reference ${sig}`);
  }
});

test("rollback reverts security_invoker on exactly the three views", () => {
  const sql = readAll(ROLLBACK);
  assert.match(sql, /ALTER VIEW %s RESET \(security_invoker\)/);
  for (const v of VIEWS) {
    assert.ok(sql.includes(v), `rollback must reset ${v}`);
  }
  // No broader DROP/TRUNCATE/DELETE on app objects in the rollback. The only
  // permitted DROP is the private ACL capture table, and the only DELETE is the
  // schema_migrations history row.
  const scrubbed = sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .replace(/DELETE FROM supabase_migrations[\s\S]*?;/i, "")
    .replace(/DROP TABLE IF EXISTS supabase_migrations\.privilege_hardening_acl_20261215000000;/gi, "");
  const forbidden = /\b(DROP|TRUNCATE|DELETE\s+FROM\s+public\.)\b/i;
  assert.ok(!forbidden.test(scrubbed), "rollback must not drop or delete app data");
});

test("migration discovers and revokes anon on the three service-desk views", () => {
  const man = JSON.parse(readAll(MANIFEST));
  const sql = readAll(MIGRATION);
  assert.deepEqual([...(man.securityInvokerViews || [])].sort(), [...VIEWS].sort());
  for (const v of VIEWS) {
    // Present in the Section D anon-revoke list and the Section E view list.
    assert.ok(sql.includes(`REVOKE ALL ON TABLE %s FROM anon`), "Section D must revoke on relations");
    assert.ok(sql.includes(v), `${v} must appear in the migration`);
    assert.match(sql, /ALTER VIEW %s SET \(security_invoker = true\)/, "Section E must set security_invoker");
  }
  // The view names must be inside the relations array (relkind-agnostic to_regclass).
  const sectionD = sql.slice(sql.indexOf("-- Section D"), sql.indexOf("-- Section E (P1): make"));
  for (const v of VIEWS) assert.ok(sectionD.includes(v), `${v} must be in Section D`);
});

test("migration does not enable security_invoker on materialized views", () => {
  const sql = readAll(MIGRATION);
  // Section E only touches plain views; guard clause requires relkind='v'.
  assert.match(sql, /\(SELECT relkind FROM pg_class WHERE oid = to_regclass\(v\)\) = 'v'/);
});

test("migration never grants anon/authenticated/PUBLIC on the views", () => {
  const sql = readAll(MIGRATION);
  for (const v of VIEWS) {
    const escaped = escapeRegExp(v);
    const bad = new RegExp(`GRANT[^;]*ON (TABLE|VIEW)\\s+${escaped}[^;]*TO[^;]*\\b(anon|authenticated|PUBLIC)\\b`, "i");
    assert.ok(!bad.test(sql), `migration must not grant ${v} to anon/authenticated/PUBLIC`);
  }
});

test("acceptance SQL covers all three views, negative and positive", () => {
  const sql = readAll(ACCEPTANCE);
  for (const v of VIEWS) {
    assert.ok(sql.includes(v), `acceptance must name ${v}`);
  }
  // Negative: anon denied; positive: authenticated and service_role retained.
  assert.match(sql, /NOT has_table_privilege\('anon', v, 'SELECT'\)/);
  assert.match(sql, /has_table_privilege\('authenticated', v, 'SELECT'\)/);
  assert.match(sql, /has_table_privilege\('service_role', v, 'SELECT'\)/);
  assert.match(sql, /must run with security_invoker=true/);
  assert.match(sql, /anon SELECT on %s must be denied/);
});

test("acceptance SQL explicitly tests all four credit RPCs, negative and positive", () => {
  const sql = readAll(ACCEPTANCE);
  for (const sig of CREDIT_SIGS) {
    assert.ok(sql.includes(sig), `acceptance must name ${sig}`);
  }
  // Negative: anon and authenticated must be denied.
  assert.match(sql, /NOT has_function_privilege\('anon', sig, 'EXECUTE'\)/);
  assert.match(sql, /NOT has_function_privilege\('authenticated', sig, 'EXECUTE'\)/);
  // Positive: service_role still works.
  assert.match(sql, /has_function_privilege\('service_role', sig, 'EXECUTE'\)/);
  assert.match(sql, /SET ROLE service_role/);
  // Cross-account denial.
  assert.match(sql, /must not execute grant_tool_credits/);
  assert.match(sql, /must not read another account snapshot/);
});

test("Edge Functions still call the credit RPCs with a service-role client", () => {
  // credit-snapshot uses authenticateUser (service-role client) and calls get_credit_snapshot.
  const cs = readAll(resolve(ROOT, "supabase/functions/credit-snapshot/index.ts"));
  assert.match(cs, /authenticateUser\(req\)/);
  assert.match(cs, /get_credit_snapshot/);

  // entitlements helper calls consume/grant on a client passed by the caller,
  // which the calling functions build from getSupabaseSecretKey().
  const ent = readAll(resolve(ROOT, "supabase/functions/_shared/entitlements.ts"));
  assert.match(ent, /consume_tool_credits/);
  assert.match(ent, /grant_tool_credits/);

  const ua = readAll(resolve(ROOT, "supabase/functions/_shared/user-auth.ts"));
  assert.match(ua, /getSupabaseSecretKey\(\)/, "authenticateUser must use the service-role key");
});

test("grade-test still calls education_finalize_cbt_grade with a service-role client", () => {
  const gt = readAll(resolve(ROOT, "supabase/functions/grade-test/index.ts"));
  assert.match(gt, /getSupabaseSecretKey\(\)/);
  assert.match(gt, /education_finalize_cbt_grade/);
});

test("visitor_presence remains reachable anonymously (public counter)", () => {
  const vp = readAll(resolve(ROOT, "src/components/home/VisitorPresence.tsx"));
  assert.match(vp, /\/rest\/v1\/rpc\/visitor_presence/);
});

test("migration contains no accidental broad grants (anon/PUBLIC) anywhere", () => {
  const sql = readAll(MIGRATION)
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ");
  // The only GRANT statements allowed are GRANT EXECUTE ... TO service_role,
  // GRANT EXECUTE ... TO authenticated (Section C preservation), and nothing to anon/PUBLIC.
  const grants = [...sql.matchAll(/\bGRANT\b[^;]*;/gi)].map((m) => m[0].replace(/\s+/g, " "));
  assert.ok(grants.length > 0, "migration must issue grants");
  for (const g of grants) {
    assert.ok(!/\bTO\b[^;]*\banon\b/i.test(g), `no GRANT may target anon: ${g}`);
    assert.ok(!/\bTO\b[^;]*\bPUBLIC\b/i.test(g), `no GRANT may target PUBLIC: ${g}`);
    assert.match(g, /ON FUNCTION %s TO (service_role|authenticated)/i, `unexpected grant shape: ${g}`);
  }
  // REVOKE must never be aimed at service_role.
  const revokes = [...sql.matchAll(/\bREVOKE\b[^;]*;/gi)].map((m) => m[0].replace(/\s+/g, " "));
  for (const r of revokes) {
    assert.ok(!/FROM\s+service_role/i.test(r), `REVOKE must never remove service_role: ${r}`);
  }
});

test("generator is reproducible: --check passes and asserts manifest/migration consistency", () => {
  const out = execFileSync(process.execPath, ["scripts/privilege-hardening-generate-migration.mjs", "--check"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.match(out, /Manifest OK: 4 credit, \d+ service-only, \d+ relations, 3 views/);
});

test("generator readCatalog sorts credit RPCs into Section A, not Section B", async () => {
  const mod = await import(resolve(ROOT, "scripts/privilege-hardening-generate-migration.mjs"));
  const snapshot = {
    functions: CREDIT_SIGS.map((sig) => ({
      sig,
      name: sig.slice(7, sig.indexOf("(")),
      anon: true,
      authenticated: true,
      definer: true,
      isTrigger: false,
      isExtension: false,
      hasAuthUid: false,
    })),
    tables: [],
    stagingFunctions: Object.fromEntries(CREDIT_SIGS.map((s) => [s, true])),
    views: [],
  };
  const out = mod.classify(snapshot);
  assert.deepEqual([...out.credit].sort(), [...CREDIT_SIGS].sort());
  assert.equal(out.serviceOnly.length, 0, "credit RPCs must not fall through to service-only");

  const sql = mod.renderMigration(out);
  const sectionA = sql.slice(sql.indexOf("Section A"), sql.indexOf("Section B"));
  for (const sig of CREDIT_SIGS) assert.ok(sectionA.includes(sig), `${sig} must be in Section A`);
  assert.ok(!sql.slice(sql.indexOf("Section B")).includes(CREDIT_SIGS[0]), "credit RPC must not appear in Section B");
});

test("generator discovers owner-rights views and skips materialized/secure views", async () => {
  const mod = await import(resolve(ROOT, "scripts/privilege-hardening-generate-migration.mjs"));
  const out = mod.classify({
    functions: [],
    tables: [],
    stagingFunctions: {},
    views: [
      { name: "v_owner", relkind: "v", reloptions: "" },
      { name: "v_secure", relkind: "v", reloptions: "{security_invoker=true}" },
      { name: "mv_owner", relkind: "m", reloptions: "" },
    ],
  });
  assert.deepEqual(out.securityInvokerViews, ["public.v_owner"], "only owner-rights plain views are flagged");

  const sql = mod.renderMigration({ ...out, tables: [] });
  const sectionE = sql.slice(sql.indexOf("Section E"));
  assert.ok(sectionE.includes("public.v_owner"));
  assert.ok(!sectionE.includes("public.v_secure"), "secure view must not be touched");
  assert.ok(!sectionE.includes("public.mv_owner"), "materialized views cannot take security_invoker");
});

test("forward migration captures exact pre-change ACLs in a private table", () => {
  const sql = readAll(MIGRATION);
  assert.match(
    sql,
    /CREATE TABLE IF NOT EXISTS supabase_migrations\.privilege_hardening_acl_20261215000000/,
    "capture table must live in supabase_migrations, never public",
  );
  assert.match(sql, /acl aclitem\[\]/);
  assert.match(sql, /reloptions text\[\]/);
  assert.match(sql, /REVOKE ALL ON TABLE supabase_migrations\.privilege_hardening_acl_20261215000000 FROM PUBLIC, anon, authenticated;/);
  // Capture inserts use ON CONFLICT DO NOTHING so idempotent re-applies never
  // overwrite the first (true pre-migration) snapshot.
  const captures = [...sql.matchAll(/INSERT INTO supabase_migrations\.privilege_hardening_acl_20261215000000[\s\S]*?ON CONFLICT \(obj_kind, obj_key\) DO NOTHING;/g)];
  assert.equal(captures.length, 4, "Sections A, B, C, D must each capture before changing privileges");
});

test("rollback restores exact captured ACLs, verifies them, and drops the capture table", () => {
  const sql = readAll(ROLLBACK);
  assert.match(sql, /aclexplode\(/);
  assert.match(sql, /acldefault\('f', owner_oid\)/);
  assert.match(sql, /acldefault\('r', owner_oid\)/);
  assert.match(sql, /WITH GRANT OPTION/);
  assert.match(sql, /ALTER VIEW %s SET \(security_invoker = %s\)/);
  assert.match(sql, /rollback ACL mismatch/);
  assert.match(sql, /rollback security_invoker mismatch/);
  assert.match(sql, /DROP TABLE IF EXISTS supabase_migrations\.privilege_hardening_acl_20261215000000;/);
  // Fallback default grants remain available only when the capture table is absent.
  assert.match(sql, /IF to_regclass\('supabase_migrations\.privilege_hardening_acl_20261215000000'\) IS NOT NULL THEN RETURN; END IF;/);
});
