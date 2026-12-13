import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {WORKSPACE_MIGRATION_PATHS} from "../src/lib/workspaceReleaseInventory.mjs";
test("original reviewed Workspace SQL bytes still match recorded staging ledger payloads",()=>{
 const receipt=JSON.parse(readFileSync(new URL("../docs/workspace-staging-migration-content-receipt.json",import.meta.url),"utf8"));
 assert.equal(receipt.project_ref,"mhodwvypfbxafamkrgsk");
 assert.equal(receipt.history_versions_reconciled,false);
 assert.equal(receipt.production_certified,false);
 assert.equal(receipt.migrations.length,14);
 assert.equal(new Set(receipt.migrations.map(r=>r.version)).size,14);
 for(const row of receipt.migrations){
  const path="supabase/migrations_archive/"+row.file;
  assert.ok(WORKSPACE_MIGRATION_PATHS.includes(path));
  assert.equal(row.statement_count,1);
  assert.equal(createHash("sha256").update(readFileSync(new URL("../"+path,import.meta.url))).digest("hex"),row.sha256);
 }
});
test("account dialog requires exact non-mutating preflight receipt and explicit success",()=>{
 const ui=readFileSync(new URL("../src/components/account/AccountControls.tsx",import.meta.url),"utf8");
 for(const marker of ["body:{action:'check'}","data?.cleanup_started!==false","data?.owner_id!==id","data?.success!==true","!deletionReady","AccountControlsContent key="])
  assert.ok(ui.includes(marker),marker);
});
