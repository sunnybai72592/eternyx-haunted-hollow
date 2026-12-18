import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { auditMigrations } from "../scripts/migration-static-rehearsal.mjs";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const load = async () => ({
  baseline: await read("supabase/migrations/20261213130000_baseline_current_prod_schema.sql"),
  ledger: await read("supabase/migrations/20261214000000_my_credit_ledger_rpc.sql"),
  retire: await read("supabase/migrations_archive/20261124191500_retire_disable_rls_and_secure_security_logs.sql"),
});

test("committed migrations pass the static contract rehearsal", async () => {
  const report = auditMigrations(await load());
  assert.deepEqual(report.failures, []);
  assert.equal(report.ok, true);
  assert.equal(report.remoteDatabaseConnected, false);
  assert.match(report.dynamicPg17Replay, /blocked_no_postgres_server/);
});

test("the credit-ledger RPC is additive, security-definer and fenced to the session user", async () => {
  const report = auditMigrations(await load());
  assert.equal(report.notes.length >= 1, true);
  const ledger = await read("supabase/migrations/20261214000000_my_credit_ledger_rpc.sql");
  assert.match(ledger, /SECURITY DEFINER/);
  assert.match(ledger, /SET search_path TO ''/);
  assert.match(ledger, /WHERE user_id = v_uid/);
  assert.doesNotMatch(ledger, /DROP TABLE|TRUNCATE|DELETE FROM/i);
});

test("the retire-disable-RLS migration is idempotent and its end-state is already in baseline", async () => {
  const report = auditMigrations(await load());
  assert.ok(report.notes.some((note) => /end-state already present in baseline/.test(note)));
  const retire = await read("supabase/migrations_archive/20261124191500_retire_disable_rls_and_secure_security_logs.sql");
  assert.match(retire, /DROP FUNCTION IF EXISTS public\.disable_rls_vulnerability_scans/);
  assert.match(retire, /FORCE ROW LEVEL SECURITY/);
});

test("a destructive ledger migration is rejected by the contract check", async () => {
  const migrations = await load();
  const report = auditMigrations({ ...migrations, ledger: `${migrations.ledger}\nDROP TABLE public.credit_ledger;\n` });
  assert.equal(report.ok, false);
  assert.ok(report.failures.some((failure) => /additive/.test(failure)));
});
