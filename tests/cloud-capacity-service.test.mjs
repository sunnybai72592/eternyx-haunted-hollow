import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {handleCapacityRequest,STAGING_URL,capacityMutationEnabled} from "../supabase/functions/_shared/cloud-capacity-service.mjs";
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
const P="33333333-3333-4333-8333-333333333333",R="44444444-4444-4444-8444-444444444444";
const hold={action:"hold",slot:1,planInstanceId:P,requestId:R};
const release={action:"release",planInstanceId:P,requestId:R};
const enabled={url:STAGING_URL,gate:"I_APPROVE_STAGING_CAPACITY_REHEARSAL",owners:A+","+B,window:new Date(Date.now()-60000).toISOString()+"/"+new Date(Date.now()+600000).toISOString(),emergencyStop:"false"};
const post=body=>new Request(STAGING_URL+"/functions/v1/cloud-capacity-rehearsal",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
function fixture(overrides={}){
 const calls=[];
 const deps={...enabled,authenticate:async()=>({user:{id:A,is_anonymous:false},client:{}}),
 list:async(_,owner)=>{calls.push(["list",owner]);return {plans:[{owner_id:owner,slot:1,plan_instance_id:P}],holds:[]};},
 mutate:async(_,owner,action)=>{calls.push([owner,action]);return {ok:true,reused:false,state:action.action==="hold"?"held":"released",request_id:R,expires_at:"2026-11-30T00:30:00Z",execution_authorized:false,actual_capacity_reserved:false};},...overrides};
 return {calls,deps};
}
async function check(body,deps,status,code){
 const response=await handleCapacityRequest(post(body),deps);
 assert.equal(response.status,status);
 assert.equal(response.headers.get("cache-control"),"no-store");
 const data=await response.json();
 assert.equal(data.execution_authorized,false);
 assert.equal(data.actual_capacity_reserved,false);
 if(code)assert.equal(data.code,code);
 return data;
}
test("production or alternate host refuses before authentication, even with gate",async()=>{
 for(const url of ["https://wcncuarekaofmfurbtbh.supabase.co","https://mhodwvypfbxafamkrgsk.supabase.co.evil.invalid",""]){
 const {deps}=fixture({url,authenticate:()=>{throw Error("must not authenticate");}});
 await check(hold,deps,503,"service_dormant");
 }
});
test("default dormant and exact two-owner gate deny mutations; list stays read-only",async()=>{
 for(const patch of [{gate:""},{owners:A},{owners:A+","+A},{owners:B+",55555555-5555-4555-8555-555555555555"}]){
 const {deps,calls}=fixture(patch);
 await check(hold,deps,403,"rehearsal_disabled");
 await check(release,deps,403,"rehearsal_disabled");
 const x=await check({action:"list"},deps,200);
 assert.equal(x.mutationEnabled,false);assert.deepEqual(calls,[["list",A]]);
 }
 assert.equal(capacityMutationEnabled(enabled,A),true);
});
test("unknown fields, foreign owners, execution actions and invalid identifiers never reach auth",async()=>{
 const {deps}=fixture({authenticate:()=>{throw Error("must not authenticate");}});
 for(const x of [{...hold,ownerId:B},{...hold,slot:5},{...hold,planInstanceId:"bad"},{...hold,command:"start"},{action:"execute"},{action:"list",owner:B},null,[]])await check(x,deps,400,"invalid_request");
 await check({action:"list",padding:"x".repeat(1200)},deps,413,"request_too_large");
});
test("unauthenticated and anonymous users fail without querying or mutating",async()=>{
 for(const user of [null,{id:A,is_anonymous:true},{id:A},{id:"bad",is_anonymous:false}]){
 const {deps,calls}=fixture({authenticate:async()=>({user,client:{}})});
 await check(hold,deps,401,"authentication_required");
 await check({action:"list"},deps,401,"authentication_required");
 assert.equal(calls.length,0);
 }
});
test("authenticated owner is bound to the exact hold/release request; retries preserve UUIDs",async()=>{
 const {deps,calls}=fixture();
 const h=await check(hold,deps,200);
 assert.equal(h.requestId,R);assert.equal(h.planInstanceId,P);assert.equal(h.state,"held");
 await check(hold,deps,200);
 const l=await check(release,deps,200);assert.equal(l.state,"released");
 assert.deepEqual(calls,[[A,hold],[A,hold],[A,release]]);
});
test("database denials map to bounded statuses; malformed or unsafe successes fail closed",async()=>{
 for(const [reason,status] of [["not_found",404],["idempotency_conflict",409],["plan_already_consumed",409],["rehearsal_quota",429],["unsupported_isolation",503],["plan_retired",409],["recovery_history_limit",429]]){
 const {deps}=fixture({mutate:async()=>({ok:false,reason})});await check(hold,deps,status,reason);
 }
 for(const data of [null,{ok:false,reason:"raw secret"},{ok:true,state:"held",actual_capacity_reserved:true},{ok:true,reused:false,state:"held",request_id:B,expires_at:"2026-11-30T00:30:00Z",execution_authorized:false,actual_capacity_reserved:false}]){
 const {deps}=fixture({mutate:async()=>data});await check(hold,deps,503,"service_unavailable");
 }
});
test("list validates ownership, shape, bound plan identity and terminal state",async()=>{
 const plan={owner_id:A,slot:1,plan_instance_id:P};
 const row={...plan,request_id:R,held_at:"2020-01-01T00:00:00Z",expires_at:"2020-01-01T00:30:00Z",released_at:null};
 let {deps}=fixture({list:async()=>({plans:[plan],holds:[row]})});
 let x=await check({action:"list"},deps,200);assert.equal(x.holds[0].state,"expired");assert.equal(x.mutationEnabled,true);
 assert.equal("owner_id" in x.plans[0],false);
 for(const snapshot of [{plans:[{...plan,owner_id:B}],holds:[]},{plans:[plan],holds:[{...row,owner_id:B}]},{plans:[plan],holds:[{...row,plan_instance_id:B}]},{plans:[plan,plan],holds:[]},{plans:[plan],holds:[{...row,released_at:"2020-01-01T00:31:00Z"}]}]){
 ({deps}=fixture({list:async()=>snapshot}));await check({action:"list"},deps,503,"service_unavailable");
 }
});
test("adapter uses authenticated service, exact owner-filtered tables and only two fixed RPCs",()=>{
 const source=readFileSync(new URL("../supabase/functions/cloud-capacity-rehearsal/index.ts",import.meta.url),"utf8");
 assert.match(source,/authenticateUser\(request\)/);
 assert.equal((source.match(/\.eq\("owner_id",owner\)/g)||[]).length,2);
 assert.deepEqual([...source.matchAll(/\.rpc\("([^"]+)"/g)].map(m=>m[1]),["cloud_rehearse_capacity_hold","cloud_release_capacity_hold"]);
 assert.match(source,/p_owner:owner/);
 assert.doesNotMatch(source,/fetch\(|Deno\.Command|docker-command-dispatch/);
});

test("absolute bounded UTC window expires, rejects future or malformed windows, and honors emergency stop",async()=>{
 const start=Date.parse("2026-12-01T10:00:00.000Z"),end=start+900000;
 const cfg={...enabled,window:new Date(start).toISOString()+"/"+new Date(end).toISOString()};
 assert.equal(capacityMutationEnabled(cfg,A,start),true);
 assert.equal(capacityMutationEnabled(cfg,A,end-1),true);
 assert.equal(capacityMutationEnabled(cfg,A,end),false);
 assert.equal(capacityMutationEnabled(cfg,A,start-1),false);
 for(const patch of [{window:""},{window:"2026-12-01/2026-12-02"},{window:new Date(start).toISOString()+"/"+new Date(end+1).toISOString()},{window:new Date(end).toISOString()+"/"+new Date(start).toISOString()},{emergencyStop:"true"},{emergencyStop:""},{emergencyStop:"FALSE"}]){
 assert.equal(capacityMutationEnabled({...cfg,...patch},A,start),false);
 }
 for(const patch of [{window:""},{emergencyStop:"true"},{emergencyStop:""}]){
 const {deps,calls}=fixture(patch);
 await check(hold,deps,403,"rehearsal_disabled");
 await check(release,deps,403,"rehearsal_disabled");
 const x=await check({action:"list"},deps,200);assert.equal(x.mutationEnabled,false);
 assert.deepEqual(calls,[["list",A]]);
 }
});
