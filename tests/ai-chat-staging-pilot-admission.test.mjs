import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {AI_CHAT_STAGING_URL,ONE_SHOT_ACTIVATION,pilotPrompt,stagingPilotDenial,orderedTurnTimestamps} from "../supabase/functions/_shared/ai-chat-staging-pilot.mjs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const uid="11111111-1111-4111-8111-111111111111",rid="22222222-2222-4222-8222-222222222222",now=Date.parse("2026-11-28T12:00:00Z");
const user={id:uid,email:"ai-chat-staging-a@example.com",app_metadata:{eternyx_fixture:"phase33-ai-chat-fixture"}};
const approved={projectUrl:AI_CHAT_STAGING_URL,activation:ONE_SHOT_ACTIVATION,user,documentId:null,sessionId:null,requestId:rid,message:pilotPrompt(rid),approvedRequestId:rid,approvedUserId:uid,expiresAt:"2026-11-28T12:10:00Z",now};
test("staging defaults dormant and rejects legacy broad activation",()=>{
 for(const activation of [undefined,"","true","APPROVED_STAGING_TEXT_PILOT"])assert.equal(stagingPilotDenial({...approved,activation}).code,"AI_CHAT_STAGING_DORMANT");
});
test("expiry must be valid, future and within fifteen minutes",()=>{
 for(const expiresAt of [undefined,"yesterday","2026-11-28T12:00:00Z","2026-11-28T12:15:01Z"])assert.equal(stagingPilotDenial({...approved,expiresAt}).code,"AI_CHAT_STAGING_DORMANT");
 assert.equal(stagingPilotDenial({...approved,approvedRequestId:undefined}).code,"AI_CHAT_STAGING_DORMANT");
 assert.equal(stagingPilotDenial({...approved,approvedUserId:"invalid"}).code,"AI_CHAT_STAGING_DORMANT");
});
test("only exact account A with authoritative marker and exact request/prompt may enter",()=>{
 assert.equal(stagingPilotDenial(approved),null);
 for(const u of [{...user,email:"ai-chat-staging-b@example.com"},{...user,id:rid},{...user,app_metadata:{},user_metadata:user.app_metadata},{...user,is_anonymous:true},null]){
  assert.equal(stagingPilotDenial({...approved,user:u}).code,"AI_CHAT_STAGING_FIXTURE_REQUIRED");
 }
 assert.equal(stagingPilotDenial({...approved,documentId:"fixture-doc"}).code,"AI_CHAT_STAGING_TEXT_ONLY");
 for(const change of [{sessionId:rid},{requestId:uid},{message:"different prompt"}])assert.equal(stagingPilotDenial({...approved,...change}).code,"AI_CHAT_STAGING_REQUEST_NOT_APPROVED");
});
test("non-staging deployments retain existing admission",()=>{
 assert.equal(stagingPilotDenial({...approved,projectUrl:"https://other.example.com",activation:undefined}),null);
});
test("message timestamps are distinct, ordered and validated",()=>{
 const t=orderedTurnTimestamps(1700000000000);
 assert.equal(Date.parse(t.assistantAt)-Date.parse(t.userAt),1);
 for(const invalid of [-1,NaN,Infinity,1.2,8640000000000000])assert.throws(()=>orderedTurnTimestamps(invalid));
});
test("edge gate is after authentication and before data lookup, credit and provider execution",()=>{
 const edge=read("supabase/functions/eternyx-ai-chat/index.ts");
 const gate=edge.indexOf("const denial = stagingPilotDenial(");
 assert.ok(edge.indexOf("await authenticateUser(req)")<gate);
 assert.ok(gate<edge.indexOf('.from("ai_documents")'));
 assert.ok(gate<edge.indexOf("await consumeToolCredits(supabase"));
 assert.ok(gate<edge.indexOf("await generateChatCompletion({ systemPrompt"));
 assert.match(edge,/if \(denial\) return reply/);
 assert.match(edge,/role: "user", content: message, created_at: userAt/);
 assert.match(edge,/role: "assistant", content: aiResponse, created_at: assistantAt/);
});
test("send lock and provider rejection handling precede external submission",()=>{
 const ui=read("src/pages/EternyxAI.tsx");
 assert.match(ui,/sendInFlight\.current \|\| isLoading/);
 assert.ok(ui.indexOf("sendInFlight.current = true;")<ui.indexOf("supabase.functions.invoke('eternyx-ai-chat'"));
 assert.match(ui,/finally \{\s*sendInFlight.current = false;/);
 const gateway=read("supabase/functions/_shared/ai-provider.ts");
 assert.match(gateway,/redirect: "error"/);
 assert.ok(gateway.indexOf("if (!response.ok)")<gateway.indexOf("const responseText = await readProviderResponse(response)"));
});
