// Static migration-contract rehearsal.
//
// This sandbox has PostgreSQL *client* tools only (no server, no Docker, no
// embedded engine), so a real PG17 replay cannot run here. This script performs
// the strongest honest check available: it validates each unapplied migration
// against the baseline production schema dump that is committed in the repo.
//
// It never connects to any database and never mutates anything.
//
// Usage:
//   node scripts/migration-static-rehearsal.mjs           # human summary
//   node scripts/migration-static-rehearsal.mjs --json    # machine report
//   node scripts/migration-static-rehearsal.mjs --strict  # exit 1 on a failed contract

import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BASELINE = "supabase/migrations/20261213130000_baseline_current_prod_schema.sql";
const LEDGER = "supabase/migrations/20261214000000_my_credit_ledger_rpc.sql";
const RETIRE = "supabase/migrations_archive/20261124191500_retire_disable_rls_and_secure_security_logs.sql";

function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

function tableBlock(sql, table) {
  const re = new RegExp(`CREATE TABLE public\\.${table}\\s*\\(([\\s\\S]*?)\\n\\);`, "i");
  const match = sql.match(re);
  return match ? match[1] : "";
}

function columnsOf(block) {
  return new Set(
    block
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^[a-z_][a-z0-9_]*\s/.test(line) && !/^(CONSTRAINT|PRIMARY|UNIQUE|FOREIGN|CHECK)\b/i.test(line))
      .map((line) => line.split(/\s+/)[0].toLowerCase()),
  );
}

export function auditMigrations({ baseline, ledger, retire }) {
  const failures = [];
  const notes = [];
  const base = stripSqlComments(baseline);

  // --- baseline must define the objects both migrations rely on ---
  const ledgerColumns = columnsOf(tableBlock(base, "credit_ledger"));
  if (ledgerColumns.size === 0) failures.push("baseline does not define public.credit_ledger");
  for (const required of ["transaction_id", "user_id", "credits", "balance_after", "feature_key", "source_key", "original_transaction_id", "created_at"]) {
    if (!ledgerColumns.has(required)) failures.push(`baseline credit_ledger is missing column ${required}`);
  }
  if (!/CREATE FUNCTION public\.is_admin\(\)/.test(base)) failures.push("baseline does not define public.is_admin()");
  if (!/CREATE TABLE public\.security_logs/.test(base)) failures.push("baseline does not define public.security_logs");

  // --- credit-ledger RPC: must be genuinely absent, additive, and fenced ---
  const ledgerSql = stripSqlComments(ledger);
  if (/CREATE (?:OR REPLACE )?FUNCTION public\.list_my_credit_ledger/i.test(base)) {
    failures.push("baseline already defines list_my_credit_ledger; migration may be redundant");
  }
  if (!/CREATE OR REPLACE FUNCTION public\.list_my_credit_ledger/i.test(ledgerSql)) failures.push("credit-ledger migration does not create list_my_credit_ledger");
  if (!/SECURITY DEFINER/i.test(ledgerSql)) failures.push("list_my_credit_ledger must be SECURITY DEFINER");
  if (!/SET search_path TO ''/i.test(ledgerSql)) failures.push("list_my_credit_ledger must pin an empty search_path");
  if (!/auth\.uid\(\)/.test(ledgerSql)) failures.push("list_my_credit_ledger must fence rows to auth.uid()");
  if (!/WHERE user_id = v_uid/i.test(ledgerSql)) failures.push("list_my_credit_ledger must filter by the session user");
  if (!/REVOKE ALL ON FUNCTION public\.list_my_credit_ledger[^;]*FROM PUBLIC/i.test(ledgerSql)) failures.push("must revoke list_my_credit_ledger from PUBLIC");
  if (!/REVOKE ALL ON FUNCTION public\.list_my_credit_ledger[^;]*FROM anon/i.test(ledgerSql)) failures.push("must revoke list_my_credit_ledger from anon");
  if (!/GRANT EXECUTE ON FUNCTION public\.list_my_credit_ledger[^;]*TO authenticated/i.test(ledgerSql)) failures.push("must grant list_my_credit_ledger to authenticated");
  if (/\b(DROP TABLE|TRUNCATE|DELETE FROM)\b/i.test(ledgerSql)) failures.push("credit-ledger migration must be additive (no destructive statements)");

  // --- retire-disable-RLS: idempotent, and detect whether it is already applied ---
  const retireSql = stripSqlComments(retire);
  if (!/DROP FUNCTION IF EXISTS public\.disable_rls_vulnerability_scans/i.test(retireSql)) failures.push("retire migration must drop the unsafe function with IF EXISTS");
  if (!/ENABLE ROW LEVEL SECURITY/i.test(retireSql)) failures.push("retire migration must re-enable RLS");
  if (!/FORCE ROW LEVEL SECURITY/i.test(retireSql)) failures.push("retire migration must force RLS on vulnerability_scans");
  if (!/REVOKE INSERT, UPDATE, DELETE ON public\.security_logs/i.test(retireSql)) failures.push("retire migration must revoke client writes on security_logs");
  if (!/to_regclass\('public\.security_logs'\)\s+IS\s+NULL/i.test(retireSql)) failures.push("retire migration must guard security_logs statements on to_regclass('public.security_logs') so it is a safe no-op where the table is absent");

  const functionAlreadyGone = !/disable_rls_vulnerability_scans/.test(base);
  const baselineHasRetirePolicies =
    /POLICY admins_select_all_security_logs ON public\.security_logs/.test(base) &&
    /POLICY users_select_own_security_logs ON public\.security_logs/.test(base);
  const baselineHasRetireComment = /Trusted security audit trail/.test(base);
  if (functionAlreadyGone && baselineHasRetirePolicies && baselineHasRetireComment) {
    notes.push("retire-disable-RLS end-state already present in baseline; applying it to prod is expected to be a no-op (still idempotent by design)");
  } else {
    notes.push("retire-disable-RLS is NOT fully reflected in baseline; verify deployed catalog before applying");
  }

  // Baseline grant drift worth an operator's attention.
  if (/GRANT SELECT,MAINTAIN ON TABLE public\.security_logs TO authenticated/i.test(base)) {
    notes.push("baseline grants MAINTAIN on security_logs to authenticated; retire migration does not revoke MAINTAIN, so review this privilege before applying");
  }

  return {
    schema: "eternyx-migration-static-rehearsal-v1",
    mode: "static_contract_no_database_connection",
    dynamicPg17Replay: "blocked_no_postgres_server_in_sandbox",
    remoteDatabaseConnected: false,
    migrations: { [LEDGER]: "unapplied_additive", [RETIRE]: "archived_idempotent" },
    notes,
    failures,
    ok: failures.length === 0,
  };
}

function load() {
  for (const path of [BASELINE, LEDGER, RETIRE]) {
    if (!existsSync(resolve(ROOT, path))) throw new Error(`missing ${path}`);
  }
  return {
    baseline: readFileSync(resolve(ROOT, BASELINE), "utf8"),
    ledger: readFileSync(resolve(ROOT, LEDGER), "utf8"),
    retire: readFileSync(resolve(ROOT, RETIRE), "utf8"),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = auditMigrations(load());
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Static migration rehearsal: ${report.ok ? "contracts pass" : "contract failure"}`);
    console.log(`Dynamic PG17 replay: ${report.dynamicPg17Replay}`);
    for (const note of report.notes) console.log(`note  ${note}`);
    for (const failure of report.failures) console.error(`fail  ${failure}`);
  }
  if (process.argv.includes("--strict") && !report.ok) process.exitCode = 1;
}
