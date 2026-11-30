import test from "node:test";
import assert from "node:assert/strict";
import {oneShotConfig,runOneShot} from "../scripts/ai-chat-staging-one-shot.mjs";
import {AI_CHAT_STAGING_URL,pilotPrompt,pilotMarker,FIXTURE_A,FIXTURE_B} from "../supabase/functions/_shared/ai-chat-staging-pilot.mjs";
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222",r="33333333-3333-4333-8333-333333333333",s="44444444-4444-4444-8444-444444444444";
const env={AI_CHAT_STAGING_URL,AI_CHAT_ONE_SHOT_APPROVAL:"APPROVE_ONE_POTENTIALLY_BILLABLE_SYNTHETIC_REQUEST",AI_CHAT_APPROVED_REQUEST_ID:r,AI_CHAT_APPROVED_USER_ID:a,AI_CHAT_STAGING_PUBLIC_KEY:"sb_publishable_fixture",AI_CHAT_FIXTURE_A_PASSWORD:"a".repeat(30),AI_CHAT_FIXTURE_B_PASSWORD:"b".repeat(30)};
test("explicit cost approval and pinned staging identity are required",()=>{
 for(const patch of [{AI_CHAT_ONE_SHOT_APPROVAL:""},{AI_CHAT_STAGING_URL:"https://wrong.example"},{AI_CHAT_APPROVED_REQUEST_ID:"bad"},{AI_CHAT_APPROVED_USER_ID:"bad"},{AI_CHAT_STAGING_PUBLIC_KEY:"sb_secret_fixture"},{AI_CHAT_FIXTURE_B_PASSWORD:env.AI_CHAT_FIXTURE_A_PASSWORD}])assert.throws(()=>oneShotConfig({...env,...patch}));
});
const json=(status,data)=>new Response(JSON.stringify(data),{status});
const history=[{role:"user",content:pilotPrompt(r),created_at:"2026-11-28T12:00:00.000Z"},{role:"assistant",content:pilotMarker(r),created_at:"2026-11-28T12:00:00.001Z"}];
function transport({leak=false,timeout=false,wrongIdentity=false}={}){
 let submits=0;
 const fetcher=async(url,opt)=>{
  assert.ok(url.startsWith(AI_CHAT_STAGING_URL+"/"));
  assert.equal(opt.redirect,"error");
  assert.equal(opt.headers.apikey,env.AI_CHAT_STAGING_PUBLIC_KEY);
  const path=url.slice(AI_CHAT_STAGING_URL.length),token=opt.headers.Authorization,body=opt.body?JSON.parse(opt.body):null;
  if(path.startsWith("/auth/v1/token?"))return json(200,{access_token:body.email===FIXTURE_A?"token-a":"token-b"});
  if(path==="/auth/v1/user")return json(200,{id:token==="Bearer token-a"?(wrongIdentity?b:a):b,email:token==="Bearer token-a"?FIXTURE_A:FIXTURE_B,app_metadata:{eternyx_fixture:"phase33-ai-chat-fixture"}});
  if(path==="/functions/v1/eternyx-ai-chat"){
   assert.deepEqual(body,{requestId:r,message:pilotPrompt(r)});
   submits++;
   if(timeout)throw Error("timeout");
   if(token==="Bearer token-b")return json(403,{code:"AI_CHAT_STAGING_FIXTURE_REQUIRED"});
   return submits===1?json(200,{success:true,sessionId:s,response:pilotMarker(r)}):json(409,{code:"REQUEST_ALREADY_PROCESSED"});
  }
  if(path.startsWith("/rest/v1/chat_history"))return json(200,token==="Bearer token-a"||leak?history:[]);
  if(path.startsWith("/rest/v1/conversation_sessions"))return json(200,[]);
  assert.fail("unexpected endpoint");
 };
 return {fetcher,submits:()=>submits};
}
test("one exact positive submission plus two denied probes and persisted ordered history",async()=>{
 const t=transport();
 assert.deepEqual(await runOneShot(oneShotConfig(env),t.fetcher,()=>{}),{requestId:r,sessionId:s});
 assert.equal(t.submits(),3);
});
test("ambiguous timeout never automatically resubmits",async()=>{
 const t=transport({timeout:true});
 await assert.rejects(runOneShot(oneShotConfig(env),t.fetcher,()=>{}),/timeout/);
 assert.equal(t.submits(),1);
});
test("cross-account leakage halts further requests",async()=>{
 const t=transport({leak:true});
 await assert.rejects(runOneShot(oneShotConfig(env),t.fetcher,()=>{}),/other account cannot read history/);
 assert.equal(t.submits(),1);
});
test("wrong dedicated identity fails before any inference request",async()=>{
 const t=transport({wrongIdentity:true});
 await assert.rejects(runOneShot(oneShotConfig(env),t.fetcher,()=>{}),/approved account A/);
 assert.equal(t.submits(),0);
});
