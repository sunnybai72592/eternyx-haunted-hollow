import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {AI_CHAT_STAGING_URL,stagingPilotDenial,orderedTurnTimestamps} from "../supabase/functions/_shared/ai-chat-staging-pilot.mjs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const user={email:"ai-chat-staging-a@example.com",app_metadata:{eternyx_fixture:"phase33-ai-chat-fixture"}};
const approved={projectUrl:AI_CHAT_STAGING_URL,activation:"APPROVED_STAGING_TEXT_PILOT",user,documentId:null};
test("staging defaults dormant even for marked accounts",()=>{
 for(const activation of [undefined,"","true","approved_staging_text_pilot"])assert.equal(stagingPilotDenial({...approved,activation}).code,"AI_CHAT_STAGING_DORMANT");
});
test("explicit activation permits only marked, nonanonymous dedicated accounts and text",()=>{
 assert.equal(stagingPilotDenial(approved),null);
 assert.equal(stagingPilotDenial({...approved,user:{...user,email:"ai-chat-staging-b@example.com"}}),null);
 for(const u of [{...user,email:"ordinary@example.com"},{...user,app_metadata:{},user_metadata:user.app_metadata},{...user,is_anonymous:true},null]){
  assert.equal(stagingPilotDenial({...approved,user:u}).code,"AI_CHAT_STAGING_FIXTURE_REQUIRED");
 }
 assert.equal(stagingPilotDenial({...approved,documentId:"fixture-doc"}).code,"AI_CHAT_STAGING_TEXT_ONLY");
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
