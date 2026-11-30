import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {deliverChatStream} from "../supabase/functions/_shared/ai-chat-stream-delivery.mjs";
import {readDeliveredChatStream,ChatStreamError} from "../src/lib/ai/chat-stream-client.mjs";
const requestId="11111111-1111-4111-8111-111111111111";
const sessionId="22222222-2222-4222-8222-222222222222";
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
const frame=data=>JSON.stringify({requestId,...data})+"\n";
const wire=data=>new Response(data,{headers:{"Content-Type":"application/x-ndjson"}});
test("client receives actual provisional deltas before database completion; saved receipt follows",async()=>{
 let release;
 const persisted=new Promise(resolve=>{release=resolve;});
 let calls=0;
 const stream=deliverChatStream(async delta=>{
  calls++;
  delta("Hello ");delta("🌍");
  await persisted;
  return reply({success:true,response:"Hello 🌍",sessionId});
 },requestId,{});
 assert.equal(stream.headers.get("cache-control"),"no-store, no-transform");
 let completed=false;
 let received;
 const first=new Promise(resolve=>{received=resolve;});
 const deltas=[];
 const result=readDeliveredChatStream(stream,{requestId,onDelta:d=>{deltas.push(d);received();}}).then(value=>{completed=true;return value;});
 await first;
 assert.equal(completed,false);
 release();
 assert.deepEqual(await result,{success:true,response:"Hello 🌍",sessionId,deltaCount:2});
 assert.deepEqual(deltas,["Hello ","🌍"]);
 assert.equal(calls,1);
});
test("database failure never returns saved success even after provisional content",async()=>{
 const deltas=[];
 const stream=deliverChatStream(async delta=>{
  delta("Provisional");
  return reply({code:"RESULT_PERSISTENCE_UNCERTAIN",error:"private database details"},503);
 },requestId,{});
 await assert.rejects(readDeliveredChatStream(stream,{requestId,onDelta:d=>deltas.push(d)}),error=>error instanceof ChatStreamError&&error.code==="RESULT_PERSISTENCE_UNCERTAIN"&&error.status===503);
 assert.deepEqual(deltas,["Provisional"]);
});
test("client rejects missing, forged, mismatched, duplicate, trailing or malformed terminal frames",async()=>{
 const delta=frame({type:"delta",content:"hello"});
 const saved=frame({type:"saved",sessionId,response:"hello"});
 for(const payload of [
  delta, saved, delta+frame({type:"saved",sessionId,response:"different"}),
  delta+frame({type:"saved",sessionId:"invalid",response:"hello"}),
  delta+frame({type:"saved",requestId:sessionId,sessionId,response:"hello"}),
  delta+saved+saved,delta+saved+"extra",delta+"not json\n",
  delta+frame({type:"delta",content:42})+saved,
 ])await assert.rejects(readDeliveredChatStream(wire(payload),{requestId}),ChatStreamError);
});
test("client handles split UTF-8 and rejects oversize or wrong media type",async()=>{
 const raw=new TextEncoder().encode(frame({type:"delta",content:"🌍 سلام"})+frame({type:"saved",sessionId,response:"🌍 سلام"}));
 let at=0;
 const stream=new Response(new ReadableStream({pull(c){if(at===raw.length)c.close();else c.enqueue(raw.slice(at,++at));}}),{headers:{"Content-Type":"application/x-ndjson"}});
 assert.equal((await readDeliveredChatStream(stream,{requestId})).response,"🌍 سلام");
 await assert.rejects(readDeliveredChatStream(wire(frame({type:"delta",content:"x".repeat(1024*1024)})),{requestId}),ChatStreamError);
 await assert.rejects(readDeliveredChatStream(reply({success:true}),{requestId}),ChatStreamError);
});
test("disconnect does not resubmit or automatically cancel admitted persistence operation",async()=>{
 let release,finished;
 const wait=new Promise(resolve=>{release=resolve;});
 const finish=new Promise(resolve=>{finished=resolve;});
 let calls=0;
 const stream=deliverChatStream(async delta=>{
  calls++;delta("start");await wait;delta("end");finished();
  return reply({success:true,response:"startend",sessionId});
 },requestId,{});
 const reader=stream.body.getReader();await reader.read();await reader.cancel();
 release();await finish;
 assert.equal(calls,1);
});
test("source retains explicit staging locks, credit-before-provider and commit-before-saved",()=>{
 const edge=readFileSync(new URL("../supabase/functions/eternyx-ai-chat/index.ts",import.meta.url),"utf8");
 assert.match(edge,/body\.responseMode !== "ndjson"/);
 assert.match(edge,/ETERNYX_AI_CHAT_CLIENT_STREAM/);
 assert.match(edge,/APPROVED_STAGING_CLIENT_STREAM/);
 assert.ok(edge.indexOf("if (denial) return reply")<edge.indexOf("const streamRequested"));
 assert.ok(edge.indexOf("await consumeToolCredits(supabase")<edge.indexOf("await generateChatCompletion({ systemPrompt"));
 assert.ok(edge.indexOf("await generateChatCompletion({ systemPrompt")<edge.indexOf('supabase.from("chat_history").insert(['));
 assert.match(edge,/return streamRequested \? deliverChatStream\(execute, body\.requestId, corsHeaders\) : execute\(\)/);
});
