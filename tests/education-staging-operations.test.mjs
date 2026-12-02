import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseEducationWorkerHealth,requireEducationMonitorSession} from "../src/lib/educationWorkerHealthContract.mjs";
import {educationStagingExecutionLocked} from "../supabase/functions/_shared/education-staging-execution-lock.mjs";
const good={schema:1,expired_due:2,ready:1,pending_review:0,cooling:0,quarantined:0,quarantined_total:0,requeue_receipts:0,empty_execution_gate:false};
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("aggregate monitoring denies malformed, private and inconsistent receipts",()=>{
 assert.deepEqual(parseEducationWorkerHealth(good),good);
 for(const bad of [null,[],{...good,ready:"1"},{...good,ready:-1},{...good,ready:1.5},{...good,ready:Number.MAX_SAFE_INTEGER+1},{...good,private_id:"unexpected"},{...good,schema:2},{...good,empty_execution_gate:true},{...good,quarantined:1},{...good,expired_due:0,ready:0}])assert.throws(()=>parseEducationWorkerHealth(bad));
 assert.equal(parseEducationWorkerHealth({...good,expired_due:0,ready:0,empty_execution_gate:true}).ready,0);
});
test("owner and token changes fail closed",()=>{
 const state={isLoading:false,isAuthenticated:true,user:{id:"A"},session:{user:{id:"A"},access_token:"tokenA"}};
 assert.equal(requireEducationMonitorSession(state,"A",true),"tokenA");
 for(const [s,o,e,t] of [[state,"B",true],[state,"A",false],[{...state,isLoading:true},"A",true],[{...state,isAuthenticated:false},"A",true],[{...state,session:null},"A",true],[{...state,session:{...state.session,user:{id:"B"}}},"A",true],[state,"A",true,"tokenB"]])assert.throws(()=>requireEducationMonitorSession(s,o,e,t));
});
test("staging global workers deny trusted execution before parsing or database initialization",()=>{
 assert.equal(educationStagingExecutionLocked("https://mhodwvypfbxafamkrgsk.supabase.co"),true);
 assert.equal(educationStagingExecutionLocked("https://other.invalid"),false);
 for(const name of ["auto-submit-tests","grade-test"]){
  const s=read("supabase/functions/"+name+"/index.ts");
  const auth=s.indexOf("if (!isTrustedServiceRequest(req))"),guard=s.indexOf("if (educationStagingExecutionLocked(Deno.env.get"),client=s.indexOf("const db = createClient");
  assert.ok(auth>=0&&auth<guard&&guard<client);
  assert.match(s,/reply\(\{ error: "Education worker execution locked in staging" \}, 423\)/);
  if(name==="grade-test")assert.ok(guard<s.indexOf("await req.json()"));
 }
});
test("panel is owner scoped, read only, hides errors and has no execution controls",()=>{
 const rpc=read("src/lib/educationWorkerHealthRpc.ts"),panel=read("src/components/education/EducationWorkerHealthPanel.tsx"),admin=read("src/pages/EducationPublicationAdmin.tsx");
 assert.match(rpc,/educationProtectedTarget\(import\.meta\.env\.VITE_SUPABASE_URL/);
 assert.match(rpc,/accessToken:async\(\)=>requireSession\(token\)/);
 assert.match(rpc,/\.rpc\("education_admin_worker_health"\)\.abortSignal\(signal\)/);
 assert.equal((rpc.match(/\.rpc\(/g)||[]).length,1);
 assert.match(panel,/queryKey:\["education-worker-health",owner\]/);
 assert.match(panel,/!q.isFetching&&!q.isError\?q.data:undefined/);
 assert.match(admin,/educationWorkerMonitorEnabled && !authLoading && !authQuery.isError && user\?\.id && <EducationWorkerHealthPanel key=\{user.id\}/);
 assert.doesNotMatch(panel+rpc,/education_worker_grade_batch|education_worker_expire|education_admin_worker_requeue|functions\.invoke/);
});
