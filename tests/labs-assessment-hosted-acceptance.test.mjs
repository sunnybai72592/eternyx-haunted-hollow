import test from "node:test";
import assert from "node:assert/strict";
import {configFromEnv,run,APPROVAL} from "../scripts/labs-assessment-hosted-acceptance.mjs";
const ref="mhodwvypfbxafamkrgsk",prod="wcncuarekaofmfurbtbh";
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
const S="123e4567-e89b-42d3-a456-426614174001",T="123e4567-e89b-42d3-a456-426614174002";
const ta=["a".repeat(24),"b".repeat(60),"c".repeat(44)].join("."),tb=["d".repeat(24),"e".repeat(60),"f".repeat(44)].join(".");
const env={ETERNYX_LABS_STAGING_REF:ref,ETERNYX_LABS_PRODUCTION_REF:prod,ETERNYX_LABS_STAGING_CONSENT:APPROVAL,
 ETERNYX_LABS_STAGING_PUBLIC_KEY:"sb_publishable_"+"a".repeat(32),ETERNYX_LABS_STAGING_JWT_A:ta,ETERNYX_LABS_STAGING_JWT_B:tb};
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer",...headers}});
const row=id=>({id,challenge_pack:"http-basics-v1",status:"stopped",requested_at:"2026-11-28T00:00:00Z",
 updated_at:"2026-11-28T00:01:00Z",expires_at:"2026-11-28T00:15:00Z",started_at:null,finished_at:"2026-11-28T00:01:00Z"});
function mock(override=()=>undefined){
 const calls=[];
 return {calls,fetcher:async(url,init)=>{
  const u=new URL(url);assert.equal(u.origin,"https://"+ref+".supabase.co");assert.equal(init.redirect,"error");
  const who=init.headers.Authorization==="Bearer "+ta?"a":init.headers.Authorization==="Bearer "+tb?"b":null;
  const body=init.body?JSON.parse(init.body):null;const path=u.pathname;
  calls.push({who,path,method:init.method,body});
  const changed=override({who,path,body,method:init.method});if(changed)return changed;
  if(path==="/auth/v1/user")return json({id:who==="a"?A:B,is_anonymous:false});
  if(path.endsWith("ctf-range-control"))return json({source:"authenticated_server",hostedAccessAvailable:false,sessions:[row(who==="a"?S:T)]});
  if(path.startsWith("/rest/"))return json({code:"42501"},403);
  if(!who)return json({message:"Invalid JWT"},401);
  if(init.method==="GET")return json({error:"Method not allowed"},405);
  return json({error:"Assessment unavailable"},503);
 }};
}
test("exact staging and consent required; cloned configuration rejected",async()=>{
 for(const x of [{...env,ETERNYX_LABS_STAGING_REF:prod},{...env,ETERNYX_LABS_STAGING_CONSENT:"no"},{...env,ETERNYX_LABS_STAGING_JWT_B:ta}])assert.throws(()=>configFromEnv(x));
 await assert.rejects(run({...configFromEnv(env)},()=>{throw Error("unexpected request");}));
});
test("two-owner dormant reads and table denials; no grants, submits or leaked identifiers",async()=>{
 const m=mock();const result=await run(configFromEnv(env),m.fetcher);
 assert.equal(result.dormantReadDenials,6);assert.equal(result.privateTableDenials,6);assert.equal(result.requests,20);
 assert.equal(result.populatedGradeIsolationVerified,false);
 assert.ok(m.calls.every(x=>x.body===null||["sessions","read"].includes(x.body.action)));
 for(const secret of [A,B,S,T,ta,tb,env.ETERNYX_LABS_STAGING_PUBLIC_KEY])assert.ok(!JSON.stringify(result).includes(secret));
});
test("unavailable must be exact locked response, not generic failure or successful grade",async()=>{
 for(const reply of [()=>json({error:"other"},503),()=>json({error:"Assessment unavailable"},503,{"cache-control":"public"}),()=>json({correct:6},200),()=>json({},404)]){
  const m=mock(x=>x.who&&x.path.endsWith("ctf-range-assessment")&&x.method==="POST"?reply():undefined);
  await assert.rejects(run(configFromEnv(env),m.fetcher));
 }
});
test("database permission denial must be actual 42501",async()=>{
 for(const reply of [()=>json([],200),()=>json({code:"PGRST301"},403),()=>json({code:"42501"},404)]){
  await assert.rejects(run(configFromEnv(env),mock(x=>x.path.startsWith("/rest/")?reply():undefined).fetcher));
 }
});
test("two actual owners and owned fixtures required",async()=>{
 for(const override of [x=>x.path==="/auth/v1/user"?json({id:A,is_anonymous:false}):undefined,
 x=>x.path.endsWith("ctf-range-control")?json({source:"authenticated_server",hostedAccessAvailable:false,sessions:[]}):undefined,
 x=>x.path.endsWith("ctf-range-control")?json({source:"authenticated_server",hostedAccessAvailable:false,sessions:[row(S)]}):undefined]){
  await assert.rejects(run(configFromEnv(env),mock(override).fetcher));
 }
});
test("missing and malformed JWT must be rejected at gateway",async()=>{
 await assert.rejects(run(configFromEnv(env),mock(x=>!x.who?json({error:"Assessment unavailable"},503):undefined).fetcher));
});
