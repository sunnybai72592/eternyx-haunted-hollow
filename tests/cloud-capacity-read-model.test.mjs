import test from "node:test";
import assert from "node:assert/strict";
import {parseCapacitySnapshot,loadCapacityReadModel} from "../src/lib/cloudCapacityReadModel.mjs";
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
const P="33333333-3333-4333-8333-333333333333",R="44444444-4444-4444-8444-444444444444";
const BASE="https://mhodwvypfbxafamkrgsk.supabase.co";
const heldAt="2026-12-01T10:00:00.000Z",expiresAt="2026-12-01T10:15:00.000Z",observedAt="2026-12-01T10:05:00.000Z";
const now=Date.parse(observedAt);
const plan={slot:1,planInstanceId:P};
const hold={...plan,requestId:R,heldAt,expiresAt,releasedAt:null,state:"held"};
const journal={owner_id:A,request_id:R,slot:1,plan_instance_id:P,held_at:heldAt,expires_at:expiresAt,released_at:null,fence:0,lease_until:null,result:null};
const base={ok:true,source:"authenticated_staging_rehearsal",execution_authorized:false,actual_capacity_reserved:false,mutationEnabled:false,observedAt,plans:[plan],holds:[hold]};
test("owner-only current and retired receipts are distinct from real infrastructure",()=>{
 const x=parseCapacitySnapshot(base,[journal],A,now);
 assert.equal(x.plans,1);assert.equal(x.holds[0].state,"held");assert.equal(x.recovery[0].state,"held");
 const y=parseCapacitySnapshot({...base,plans:[],holds:[]},[{...journal,released_at:observedAt}],A,now);
 assert.equal(y.plans,0);assert.equal(y.holds.length,0);assert.equal(y.recovery[0].state,"retired");assert.equal(y.recovery[0].released,true);
});
test("foreign, incomplete, stale, unsafe and contradictory snapshots fail closed",()=>{
 for(const x of [{...base,actual_capacity_reserved:true},{...base,execution_authorized:true},{...base,plans:[plan,plan]},{...base,holds:[{...hold,state:"released"}]},{...base,observedAt:"2026-12-01T09:00:00.000Z"},{...base,holds:[]}]){
 assert.throws(()=>parseCapacitySnapshot(x,[journal],A,now));
 }
 for(const rows of [[],[{...journal,owner_id:B}],[journal,journal],[{...journal,fence:4}],[{...journal,result:"verified"}],[{...journal,released_at:observedAt}],[{...journal,request_id:B}]]){
 assert.throws(()=>parseCapacitySnapshot(base,rows,A,now));
 }
});
test("client issues only owner-filtered read requests against exact staging origin",async()=>{
 const calls=[];
 const snapshot={...base,observedAt:new Date().toISOString(),plans:[],holds:[]};
 const fetcher=async(url,opt)=>{
  calls.push({url,opt});
  return new Response(JSON.stringify(url.includes("/functions/")?snapshot:[]),{headers:{"cache-control":"no-store"}});
 };
 const args={url:BASE,key:"sb_publishable_test",token:"opaque-test-token",owner:A,fetcher};
 assert.equal((await loadCapacityReadModel(args)).plans,0);
 assert.equal(calls.length,2);assert.equal(calls[0].opt.method,"POST");
 assert.deepEqual(JSON.parse(calls[0].opt.body),{action:"list"});
 assert.equal(calls[1].opt.method,"GET");
 const rest=new URL(calls[1].url);
 assert.equal(rest.pathname,"/rest/v1/cloud_capacity_recovery");
 assert.equal(rest.searchParams.get("owner_id"),"eq."+A);assert.equal(rest.searchParams.get("limit"),"65");
 for(const {opt} of calls){assert.equal(opt.redirect,"error");assert.equal(opt.headers.Authorization,"Bearer opaque-test-token");assert.equal(opt.cache,"no-store");}
 for(const url of ["https://wcncuarekaofmfurbtbh.supabase.co",BASE+".evil.invalid",BASE+"/"]){await assert.rejects(loadCapacityReadModel({...args,url}));}
 assert.equal(calls.length,2);
});
