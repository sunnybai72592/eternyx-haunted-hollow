import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readPendingReceipt,savePendingReceipt,clearPendingReceipt,classifyChatFailure,historyPage} from "../src/lib/ai/chat-recovery.mjs";
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222",rid="33333333-3333-4333-8333-333333333333",sid="44444444-4444-4444-8444-444444444444";
function store(){const map=new Map();return {map,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
test("receipt is scoped to exact account and contains no prompt or access token",()=>{
 const s=store();
 assert.equal(savePendingReceipt(s,a,{requestId:rid,sessionId:sid,prompt:"private",token:"secret"}),true);
 assert.deepEqual(readPendingReceipt(s,a),{requestId:rid,sessionId:sid});
 assert.equal(readPendingReceipt(s,b),null);
 assert.doesNotMatch([...s.map.values()][0],/private|secret/);
 assert.equal(clearPendingReceipt(s,a,b),false);
 assert.equal(clearPendingReceipt(s,a,rid),true);
 assert.equal(readPendingReceipt(s,a),null);
});
test("malformed receipts and storage exceptions fail safely",()=>{
 const s=store();s.setItem("eternyx.ai.pending."+a,JSON.stringify({owner:b,requestId:rid,sessionId:null}));
 assert.equal(readPendingReceipt(s,a),null);
 assert.equal(savePendingReceipt(null,a,{requestId:rid,sessionId:null}),false);
 assert.equal(savePendingReceipt(s,a,{requestId:"invalid",sessionId:null}),false);
 assert.equal(savePendingReceipt(s,a,{requestId:rid,sessionId:null}),true);
 assert.deepEqual(readPendingReceipt(s,a),{requestId:rid,sessionId:null});
});
test("transport, duplicate, provider and persistence uncertainty never become safe retries",()=>{
 for(const [status,code] of [[undefined,undefined],[503,"RESULT_PERSISTENCE_UNCERTAIN"],[409,"REQUEST_ALREADY_PROCESSED"],[429,"AI_PROVIDER_RATE_LIMIT"],[503,"CREDIT_SERVICE_UNAVAILABLE"],[402,undefined],[403,undefined]])assert.equal(classifyChatFailure(status,code).uncertain,true);
 for(const [status,code] of [[401,undefined],[402,"INSUFFICIENT_CREDITS"],[403,"FEATURE_NOT_ENTITLED"],[422,"NO_DOCUMENT_EVIDENCE"],[409,"DOCUMENT_NOT_READY"],[503,"AI_CHAT_STAGING_DORMANT"]])assert.equal(classifyChatFailure(status,code).uncertain,false);
});
test("history returns chronological visible window, never mutates input and caps at 500",()=>{
 const rows=Array.from({length:501},(_,i)=>501-i);
 const recent=historyPage(rows);
 assert.equal(recent.hasOlder,true);assert.equal(recent.messages.length,50);assert.equal(recent.messages[49],501);assert.equal(rows[0],501);
 assert.equal(historyPage(rows,100).messages.length,100);
 assert.equal(historyPage(rows,10000).messages.length,500);
 assert.deepEqual(historyPage([3,2,1]),{messages:[1,2,3],hasOlder:false});
});
test("staging UI blocks sends, normal sends record before invocation, no auto retry",()=>{
 const ui=readFileSync(new URL("../src/pages/EternyxAI.tsx",import.meta.url),"utf8");
 assert.match(ui,/if \(textOnlyPilot \|\| pendingReceipt \|\| readPendingReceipt/);
 assert.ok(ui.indexOf("savePendingReceipt(receiptStorage(), userId, receipt)")<ui.indexOf("supabase.functions.invoke('eternyx-ai-chat'"));
 assert.match(ui,/requestId: receipt.requestId/);
 assert.match(ui,/if \(!failure.uncertain\) clearReceipt\(\)/);
 assert.match(ui,/if \(clearPendingReceipt\(receiptStorage\(\), userId, pendingReceipt.requestId\)\)/);
 assert.match(ui,/\.limit\(limit \+ 1\)/);
 assert.match(ui,/\.order\('id', \{ ascending: false \}\)/);
 assert.match(ui,/disabled=\{isLoading \|\| textOnlyPilot\}/);
});
