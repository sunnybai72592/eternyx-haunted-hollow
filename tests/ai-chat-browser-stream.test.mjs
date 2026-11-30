import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {browserStreamEnabled,isBrowserStreamFixture,requestBrowserStream,browserStreamPrompt,STAGING_CHAT_URL} from "../src/lib/ai/chat-browser-stream.mjs";
import {stagingBuildEnv,STAGING_REF} from "../scripts/build-cloudflare-staging.mjs";
const uid="11111111-1111-4111-8111-111111111111",requestId="22222222-2222-4222-8222-222222222222",sessionId="33333333-3333-4333-8333-333333333333";
const user={id:uid,email:"ai-chat-staging-a@example.com",app_metadata:{eternyx_fixture:"phase33-ai-chat-fixture"},is_anonymous:false};
const marker="ETERNYX-STAGING-"+requestId;
const config=()=>({url:STAGING_CHAT_URL,key:"sb_publishable_fixture",user,uid,token:"fixture-token",requestId,signal:new AbortController().signal,isCurrent:()=>true});
const wire=frames=>new Response(frames.map(f=>JSON.stringify({requestId,...f})+"\n").join(""),{headers:{"Content-Type":"application/x-ndjson"}});
const complete=()=>wire([{type:"delta",content:"ETERNYX-STAGING-"},{type:"delta",content:requestId},{type:"saved",sessionId,response:marker}]);
test("browser pilot requires exact staging, text-only mode and explicit frontend opt-in",()=>{
 const settings={url:STAGING_CHAT_URL,textOnly:true,flag:"true"};
 assert.equal(browserStreamEnabled(settings),true);
 for(const x of [{url:"https://production.supabase.co"},{textOnly:false},{flag:undefined},{flag:"false"}])assert.equal(browserStreamEnabled({...settings,...x}),false);
 const env={VITE_SUPABASE_PROJECT_ID:STAGING_REF,VITE_SUPABASE_URL:STAGING_CHAT_URL,VITE_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture"};
 assert.equal(stagingBuildEnv(env).VITE_AI_CHAT_BROWSER_STREAM_PILOT,"false");
 assert.equal(stagingBuildEnv({...env,VITE_AI_CHAT_BROWSER_STREAM_PILOT:"true"}).VITE_AI_CHAT_BROWSER_STREAM_PILOT,"true");
});
test("only verified fixture A and matching account identity may submit",async()=>{
 assert.equal(isBrowserStreamFixture(user,uid),true);
 for(const invalid of [{...user,id:sessionId},{...user,email:"ai-chat-staging-b@example.com"},{...user,is_anonymous:true},{...user,app_metadata:{},user_metadata:{eternyx_fixture:"phase33-ai-chat-fixture"}}]){
  assert.equal(isBrowserStreamFixture(invalid,uid),false);
  await assert.rejects(requestBrowserStream({...config(),user:invalid},()=>assert.fail("Unexpected network")));
 }
 for(const invalid of [{url:"https://production.supabase.co"},{key:"sb_secret_fixture"},{requestId:"invalid"},{isCurrent:()=>false}]){
  await assert.rejects(requestBrowserStream({...config(),...invalid},()=>assert.fail("Unexpected network")));
 }
});
test("one exact authenticated POST returns genuine deltas and validates saved marker",async()=>{
 let calls=0;const deltas=[];
 const result=await requestBrowserStream({...config(),onDelta:x=>deltas.push(x)},async(url,init)=>{
  calls++;assert.equal(url,STAGING_CHAT_URL+"/functions/v1/eternyx-ai-chat");
  assert.equal(init.method,"POST");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
  assert.equal(init.headers.Authorization,"Bearer fixture-token");assert.equal(init.headers.apikey,"sb_publishable_fixture");
  assert.deepEqual(JSON.parse(init.body),{requestId,message:browserStreamPrompt(requestId),responseMode:"ndjson"});
  return complete();
 });
 assert.equal(calls,1);assert.equal(result.response,marker);assert.equal(result.sessionId,sessionId);assert.deepEqual(deltas,["ETERNYX-STAGING-",requestId]);
});
test("interrupted, wrong answer, HTTP failure and stale account never retry",async()=>{
 for(const make of [()=>wire([{type:"delta",content:"partial"}]),()=>wire([{type:"delta",content:"wrong"},{type:"saved",sessionId,response:"wrong"}]),()=>new Response(null,{status:503}),()=>{throw Error("network");}]){
  let calls=0;await assert.rejects(requestBrowserStream(config(),async()=>{calls++;return make();}));assert.equal(calls,1);
 }
 let current=true,calls=0;
 await assert.rejects(requestBrowserStream({...config(),isCurrent:()=>current,onDelta:()=>{current=false;}},async()=>{calls++;return complete();}));assert.equal(calls,1);
 const controller=new AbortController();controller.abort();
 await assert.rejects(requestBrowserStream({...config(),signal:controller.signal},()=>assert.fail("Aborted request reached network")));
});
test("browser panel uses fresh identity, receipt before transport, provisional output and explicit consent",()=>{
 const ui=readFileSync(new URL("../src/components/ai/StagingChatStreamPilot.tsx",import.meta.url),"utf8");
 const page=readFileSync(new URL("../src/pages/EternyxAI.tsx",import.meta.url),"utf8");
 assert.match(ui,/supabase\.auth\.getUser\(session\.access_token\)/);
 assert.ok(ui.indexOf("savePendingReceipt(receiptStorage(), userId, receipt)")<ui.indexOf("await requestBrowserStream("));
 assert.match(ui,/window\.confirm\(/);
 assert.match(ui,/attempted\.current = true/);
 assert.match(ui,/setPhase\(submitted \? 'uncertain' : 'blocked'\)/);
 assert.match(ui,/clearPendingReceipt\(receiptStorage\(\), userId, requestId\)/);
 assert.match(ui,/Receiving AI response — not saved yet/);
 assert.match(ui,/Saved response confirmed/);
 assert.match(page,/browserPilot && <StagingChatStreamPilot/);
 assert.match(page,/if \(textOnlyPilot \|\| pendingReceipt \|\| readPendingReceipt/);
 assert.match(page,/onSaved=\{\(\) => \{ void loadSessions\(userId\); \}\}/);
});
