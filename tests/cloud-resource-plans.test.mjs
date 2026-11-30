import test from "node:test";
import assert from "node:assert/strict";
import {PLAN_LIMITS,validPlan,parseResourcePlans,summarizeResourcePlans,requestResourcePlans} from "../src/lib/cloudResourcePlans.mjs";
const owner="11111111-1111-4111-8111-111111111111";
const plan={slot:1,provider:"aws",environment:"staging",workload:"container",cpu_cores:2,memory_mib:2048,storage_gib:10,duration_minutes:60};
const row={...plan,owner_id:owner,created_at:"2026-11-30T00:00:00Z"};
const config={url:"https://offline-cloud.invalid",key:"sb_publishable_fixture",token:"fixture",owner};
test("finite slots and per-plan bounds enforce aggregate planning limits",()=>{
 const rows=parseResourcePlans([1,2,3,4].map(slot=>({...row,slot})),owner);
 assert.deepEqual(summarizeResourcePlans(rows),PLAN_LIMITS);
 for(const patch of [{slot:5},{cpu_cores:3},{memory_mib:257},{storage_gib:11},{duration_minutes:16},{environment:"production"},{provider:"cloudflare"},{workload:"namespace"}])assert.equal(validPlan({...plan,...patch}),false);
 assert.equal(validPlan({...plan,provider:"kubernetes",workload:"namespace"}),true);
 for(const bad of [[row,row],[{...row,owner_id:"22222222-2222-4222-8222-222222222222"}],[{...row,status:"running"}]])assert.throws(()=>parseResourcePlans(bad,owner));
});
test("transport is fixed, owner scoped, and never sends extra fields",async()=>{
 const calls=[];
 const fetcher=async(url,init)=>{calls.push({url:new URL(url),init});return new Response(JSON.stringify([row]),{status:200});};
 await requestResourcePlans({...config,fetcher});
 await requestResourcePlans({...config,action:"add",plan:{...plan,owner_id:"foreign",command:"not forwarded"},fetcher});
 await requestResourcePlans({...config,action:"remove",slot:1,fetcher});
 assert.deepEqual(calls.map(c=>c.init.method),["GET","POST","DELETE"]);
 assert.ok(calls.every(c=>c.url.pathname==="/rest/v1/cloud_resource_plans"&&c.init.redirect==="error"));
 assert.deepEqual(JSON.parse(calls[1].init.body),plan);
 assert.equal(calls[2].url.searchParams.get("owner_id"),"eq."+owner);
 assert.equal(calls[2].url.searchParams.get("slot"),"eq.1");
});
test("unsafe activation and unconfirmed mutations rejected",async()=>{
 let calls=0;
 const fetcher=async()=>{calls++;return new Response("[]",{status:200});};
 for(const patch of [{action:"provision"},{action:"add",plan:{...plan,cpu_cores:3}},{action:"remove",slot:5},{key:"sb_secret_fixture"},{url:"http://offline-cloud.invalid"}])await assert.rejects(()=>requestResourcePlans({...config,...patch,fetcher}));
 assert.equal(calls,0);
 await assert.rejects(()=>requestResourcePlans({...config,action:"remove",slot:1,fetcher}));
 assert.equal(calls,1);
});
