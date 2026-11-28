import test from "node:test";
import assert from "node:assert/strict";
import {provisionConfig,provisionAndVerify} from "../scripts/ai-chat-staging-provision.mjs";
const base="https://mhodwvypfbxafamkrgsk.supabase.co";
const env={AI_CHAT_STAGING_URL:base,AI_CHAT_FIXTURE_APPROVAL:"PROVISION_TWO_DEDICATED_AI_CHAT_STAGING_ACCOUNTS",AI_CHAT_STAGING_PUBLIC_KEY:"sb_publishable_fixture",AI_CHAT_STAGING_ADMIN_KEY:"sb_secret_fixture",AI_CHAT_FIXTURE_A_PASSWORD:"a".repeat(30),AI_CHAT_FIXTURE_B_PASSWORD:"b".repeat(30)};
const ids=["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222"];
const emails=["ai-chat-staging-a@example.com","ai-chat-staging-b@example.com"];
const users=ids.map((id,i)=>({id,email:emails[i],app_metadata:{eternyx_fixture:"phase33-ai-chat-fixture"}}));
const jwt=i=>"x."+Buffer.from(JSON.stringify({role:"authenticated",iss:base+"/auth/v1",sub:ids[i],exp:Math.floor(Date.now()/1000)+600})).toString("base64url")+".x";
const tokens=[jwt(0),jwt(1)];
test("explicit approval, staging target, distinct strong passwords and separated keys required",()=>{
 assert.throws(()=>provisionConfig({...env,AI_CHAT_STAGING_URL:"https://other.supabase.co"},"--verify"));
 assert.throws(()=>provisionConfig({...env,AI_CHAT_FIXTURE_APPROVAL:""},"--verify"));
 assert.throws(()=>provisionConfig({...env,AI_CHAT_FIXTURE_B_PASSWORD:env.AI_CHAT_FIXTURE_A_PASSWORD},"--verify"));
 assert.throws(()=>provisionConfig({...env,AI_CHAT_STAGING_ADMIN_KEY:env.AI_CHAT_STAGING_PUBLIC_KEY},"--verify"));
 assert.throws(()=>provisionConfig(env,"--run-one"));
 assert.equal(provisionConfig(env,"--check-config").mode,"--check-config");
});
const json=(status,data)=>new Response(data===undefined?null:JSON.stringify(data),{status});
test("one explicitly selected Auth Admin creation followed by authenticated identity proof",async()=>{
 let calls=0;
 const out=await provisionAndVerify(provisionConfig(env,"--provision-a"),async(url,opt)=>{
  assert.ok(url.startsWith(base+"/"));
  calls++;
  if(calls===1){assert.ok(url.endsWith("/auth/v1/admin/users"));assert.equal(opt.headers.apikey,env.AI_CHAT_STAGING_ADMIN_KEY);assert.equal(JSON.parse(opt.body).email,emails[0]);return json(201,users[0]);}
  if(calls===2){assert.ok(url.includes("/token?"));return json(200,{user:users[0],access_token:tokens[0]});}
  assert.ok(url.endsWith("/auth/v1/user"));return json(200,users[0]);
 },()=>{});
 assert.equal(calls,3);assert.deepEqual(out,{created:true});
});
test("failed creation stops; existing account never reset",async()=>{
 let calls=0;
 await assert.rejects(provisionAndVerify(provisionConfig(env,"--provision-b"),async()=>{calls++;return json(422,{});},()=>{}),/creation unconfirmed/);
 assert.equal(calls,1);
});
test("verification rejects unmarked accounts before any fixture writes",async()=>{
 let calls=0;
 await assert.rejects(provisionAndVerify(provisionConfig(env,"--verify"),async()=>{calls++;return json(200,{user:{...users[0],app_metadata:{}},access_token:tokens[0]});},()=>{}),/login\/marker/);
 assert.equal(calls,1);
});
function fixtureFetcher({leak=false}={}){
 let session=null,rows=[],cleanup=false,chatCalls=0;
 const fetcher=async(url,opt)=>{
  assert.ok(url.startsWith(base+"/"));
  const path=url.slice(base.length),body=opt.body===undefined?undefined:JSON.parse(opt.body);
  const token=opt.headers.Authorization?.replace("Bearer ",""),i=tokens.indexOf(token);
  const admin=opt.headers.apikey===env.AI_CHAT_STAGING_ADMIN_KEY;
  if(path.startsWith("/auth/v1/token?")){const j=emails.indexOf(body.email);return json(200,{user:users[j],access_token:tokens[j]});}
  if(path==="/auth/v1/user")return json(200,users[i]);
  if(path.startsWith("/functions/v1/")){chatCalls++;assert.ok(i===-1||!body.message||body.requestId==="bad");return json(i===-1?401:400,{});}
  if(path.startsWith("/rest/v1/conversation_sessions")){
   if(opt.method==="POST"){assert.ok(admin);session=body;return json(201);}
   if(opt.method==="DELETE"){assert.ok(admin&&path.includes(session.id)&&path.includes(ids[0]));session=null;rows=[];cleanup=true;return json(204);}
   return json(200,session&&(i===0||admin)?[{id:session.id}]:[]);
  }
  if(path.startsWith("/rest/v1/chat_history")){
   if(opt.method==="POST"){if(!admin)return json(403,{});rows=body;return json(201);}
   if(i===-1)return json(403,{});
   return json(200,i===0||leak?rows:[]);
  }
  assert.fail("unexpected endpoint");
 };
 return {fetcher,stats:()=>({cleanup,chatCalls})};
}
test("owner reads, other account denied, browser forge denied, fixture cleaned; no valid AI prompt",async()=>{
 const f=fixtureFetcher();
 assert.deepEqual(await provisionAndVerify(provisionConfig(env,"--verify"),f.fetcher,()=>{}),{verified:true,providerCalled:false});
 assert.deepEqual(f.stats(),{cleanup:true,chatCalls:3});
});
test("cross-account leak fails closed and cleans disposable fixture",async()=>{
 const f=fixtureFetcher({leak:true});
 await assert.rejects(provisionAndVerify(provisionConfig(env,"--verify"),f.fetcher,()=>{}),/other account cannot read fixture/);
 assert.equal(f.stats().cleanup,true);
});
