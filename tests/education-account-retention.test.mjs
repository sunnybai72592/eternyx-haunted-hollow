import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {inspectEducationAccountDeletion,educationDeletionPreflightEnabled} from "../supabase/functions/_shared/education-account-delete-preflight.mjs";
const owner="00000000-0000-4000-8000-000000000030";
test("only exact staging target with explicit opt-in can enable candidate",()=>{
 assert.equal(educationDeletionPreflightEnabled(undefined,undefined),false);
 assert.equal(educationDeletionPreflightEnabled("false","https://unknown.invalid"),false);
 assert.equal(educationDeletionPreflightEnabled("true","https://mhodwvypfbxafamkrgsk.supabase.co"),true);
 assert.throws(()=>educationDeletionPreflightEnabled("true","https://unknown.invalid"));
 assert.throws(()=>educationDeletionPreflightEnabled("TRUE","https://mhodwvypfbxafamkrgsk.supabase.co"));
});
test("strict service receipt and owner binding; unavailable fails closed",async()=>{
 for(const data of ["clear","review_required"]){
  const c={rpc:async(name,args)=>{assert.equal(name,"education_account_deletion_preflight");assert.deepEqual(args,{p_user:owner});return {data,error:null};}};
  assert.deepEqual(await inspectEducationAccountDeletion(c,owner),{allowed:data==="clear",reason:data==="clear"?null:"education_records"});
 }
 for(const result of [{data:null},{data:"allowed"},{data:"clear",error:{}},null])await assert.rejects(inspectEducationAccountDeletion({rpc:async()=>result},owner));
 await assert.rejects(inspectEducationAccountDeletion({rpc:()=>{throw Error("Unexpected RPC");}},"bad"));
});
test("candidate preflight precedes destructive cleanup and preserves Workspace receipt",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const edge=read("supabase/functions/delete-account/index.ts"),sql=read("scripts/sql/education-production-review-account-retention.sql");
 assert.ok(edge.indexOf("await inspectEducationAccountDeletion(supabase, user.id)")<edge.indexOf("await removeOwnedStorage("));
 assert.match(edge,/eligible: eligibility.allowed, reason: eligibility.reason/);
 assert.match(edge,/if \(!eligibility.allowed\)/);
 assert.match(sql,/TO service_role;/);
 assert.doesNotMatch(sql,/\b(?:DELETE FROM|UPDATE|INSERT INTO)\s+public\./i);
});

test("Workspace denial independently terminates before Education and either cleanup path",()=>{
 const edge=readFileSync(new URL("../supabase/functions/delete-account/index.ts",import.meta.url),"utf8");
 const workspace=edge.indexOf("await inspectWorkspaceAccountDeletion(supabase, user.id)");
 const deny=edge.indexOf("if (!workspace.allowed)");
 const education=edge.indexOf("const educationEnabled = educationDeletionPreflightEnabled(");
 const cleanup=edge.indexOf("await removeOwnedStorage(");
 assert.ok(workspace>=0 && deny>workspace && education>deny && cleanup>education);
 const blocked=edge.slice(deny,education);
 assert.match(blocked,/if \(checking\) return json\(\{ schema: "eternyx\.account-deletion\.workspace-preflight\.v1"/);
 assert.match(blocked,/eligible: false, reason: workspace\.reason, owner_id: user\.id, cleanup_started: false/);
 assert.match(blocked,/return json\(\{ error: "Shared Workspace records require account-deletion review\.[^"]*" \}, 409\)/);
 assert.doesNotMatch(blocked,/await inspectEducationAccountDeletion|removeOwnedStorage|deleteUser/);
});
