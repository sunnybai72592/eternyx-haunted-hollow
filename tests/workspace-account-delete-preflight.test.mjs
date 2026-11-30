import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {inspectWorkspaceAccountDeletion,WORKSPACE_SHARED_DELETE_REFERENCES} from "../supabase/functions/_shared/workspace-account-delete-preflight.mjs";
const owner="11111111-1111-4111-8111-111111111111";
function client(results,readiness={data:true,error:null}){
 const calls=[];
 return {calls,rpc:async(name)=>{assert.equal(name,"workspace_account_delete_readiness");return readiness;},from(table){
  const entry={table,filters:[]};calls.push(entry);
  return {select(columns,options){entry.columns=columns;entry.options=options;return this;},
   eq(...args){entry.filters.push(["eq",...args]);return this;},
   neq(...args){entry.filters.push(["neq",...args]);return Promise.resolve(results[calls.length-1]??{count:0,error:null});}};
 }};
}
test("shared owner and historical dependencies block before file cleanup",async()=>{
 const owned=client([{count:1,error:null}]);
 assert.deepEqual(await inspectWorkspaceAccountDeletion(owned,owner),{allowed:false,reason:"owned_shared_team"});
 assert.equal(owned.calls.length,1);
 const former=client([{count:0,error:null},{count:1,error:null}]);
 assert.deepEqual(await inspectWorkspaceAccountDeletion(former,owner),{allowed:false,reason:"owned_shared_history"});
 const historical=client([...Array.from({length:1+WORKSPACE_SHARED_DELETE_REFERENCES.length},()=>({count:0,error:null})),{count:1,error:null}]);
 assert.deepEqual(await inspectWorkspaceAccountDeletion(historical,owner),{allowed:false,reason:"shared_history_reference"});
 const clean=client([]);
 assert.deepEqual(await inspectWorkspaceAccountDeletion(clean,owner),{allowed:true,reason:null});
 assert.equal(clean.calls.length,1+2*WORKSPACE_SHARED_DELETE_REFERENCES.length);
 assert.ok(clean.calls.every(c=>c.options.head&&c.options.count==="exact"&&c.filters.some(f=>f.includes(owner))));
 for(const result of [{count:null,error:null},{count:0,error:{code:"500"}},{count:-1,error:null}])
  await assert.rejects(()=>inspectWorkspaceAccountDeletion(client([result]),owner));
});
test("endpoint preflights shared references before Storage or profile deletion",()=>{
 const s=readFileSync(new URL("../supabase/functions/delete-account/index.ts",import.meta.url),"utf8");
 assert.ok(s.indexOf("await inspectWorkspaceAccountDeletion(supabase, user.id)")<s.indexOf("await removeOwnedStorage("));
 assert.ok(s.includes("if (!workspace.allowed)")&&s.includes("503"));
 assert.ok(s.indexOf("if (checking) return json(")<s.indexOf("await removeOwnedStorage("));
});

test("missing cascade deployment fails before any dependency or cleanup query",async()=>{
 for(const receipt of [{data:false,error:null},{data:null,error:{code:"PGRST202"}},{data:"true",error:null}]){
  const c=client([],receipt);
  await assert.rejects(()=>inspectWorkspaceAccountDeletion(c,owner),/cascade readiness/);
  assert.equal(c.calls.length,0);
 }
});
