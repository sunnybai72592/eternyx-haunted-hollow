import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readChatCompletionStream} from "../supabase/functions/_shared/ai-provider-stream.mjs";
const encoder=new TextEncoder();
const event=(delta,finish_reason=null)=>"data: "+JSON.stringify({choices:[{index:0,delta,finish_reason}]})+"\r\n\r\n";
const end=event({},"stop")+"data: [DONE]\r\n\r\n";
function response(raw,chunkSize=7,type="text/event-stream; charset=utf-8"){
 const bytes=typeof raw==="string"?encoder.encode(raw):raw;
 let offset=0;
 return new Response(new ReadableStream({pull(c){if(offset>=bytes.length){c.close();return;}c.enqueue(bytes.slice(offset,offset+chunkSize));offset+=chunkSize;}}),{headers:{"Content-Type":type}});
}
test("fragmented UTF-8, CRLF, multiple events and reasoning never leak hidden content",async()=>{
 const deltas=[];
 const payload=event({role:"assistant"})+event({reasoning:"private chain",content:"Hello "})+event({content:"🌍 سلام"})+end;
 assert.equal(await readChatCompletionStream(response(payload,1),{onDelta:d=>deltas.push(d)}),"Hello 🌍 سلام");
 assert.deepEqual(deltas,["Hello ","🌍 سلام"]);
});
test("usage-only frames and LF SSE syntax are accepted",async()=>{
 const payload=(event({content:"answer"})+event({},"stop")+'data: {"choices":[],"usage":{"total_tokens":12}}\r\n\r\n'+"data: [DONE]\r\n\r\n").replaceAll("\r\n","\n");
 assert.equal(await readChatCompletionStream(response(payload,1000)),"answer");
});
test("partial, malformed, empty, tool, truncated and provider-error streams fail closed",async()=>{
 const invalid=[
  event({content:"partial"}),
  event({content:"partial"})+"data: [DONE]\n\n",
  event({content:"partial"})+event({},"length")+"data: [DONE]\n\n",
  "data: not json\n\n",
  'data: {"error":{"message":"private"}}\n\n',
  end,
  event({tool_calls:[{}]})+end,
  event({content:42})+end,
  event({content:"answer"})+event({},"stop")+event({content:"unexpected"})+"data: [DONE]\n\n",
 ];
 for(const payload of invalid)await assert.rejects(readChatCompletionStream(response(payload)));
});
test("wrong content type, oversized streams, invalid UTF-8 and stream interruption fail",async()=>{
 await assert.rejects(readChatCompletionStream(response("{}",2,"application/json")));
 await assert.rejects(readChatCompletionStream(response(event({content:"answer"})+end),{maxBytes:25}));
 await assert.rejects(readChatCompletionStream(response(Uint8Array.from([255,254]))));
 const broken=new Response(new ReadableStream({start(c){c.enqueue(encoder.encode(event({content:"partial"})));c.error(Error("network"));}}),{headers:{"Content-Type":"text/event-stream"}});
 await assert.rejects(readChatCompletionStream(broken));
});
test("streaming remains explicit staging-only and existing credit and persistence gates are unchanged",()=>{
 const gateway=readFileSync(new URL("../supabase/functions/_shared/ai-provider.ts",import.meta.url),"utf8");
 const edge=readFileSync(new URL("../supabase/functions/eternyx-ai-chat/index.ts",import.meta.url),"utf8");
 assert.match(gateway,/Deno\.env\.get\("SUPABASE_URL"\) === "https:\/\/mhodwvypfbxafamkrgsk\.supabase\.co"/);
 assert.match(gateway,/Deno\.env\.get\("ETERNYX_AI_CHAT_STREAMING"\) === "APPROVED_STAGING_STREAMING"/);
 assert.match(gateway,/streaming \? \{ stream: true \} : \{\}/);
 assert.match(gateway,/AIProviderError\("Provider stream did not complete", "invalid_response", false\)/);
 assert.ok(edge.indexOf("if (denial) return reply")<edge.indexOf("await consumeToolCredits(supabase"));
 assert.ok(edge.indexOf("await consumeToolCredits(supabase")<edge.indexOf("await generateChatCompletion({ systemPrompt"));
 assert.ok(edge.indexOf("await generateChatCompletion({ systemPrompt")<edge.indexOf('supabase.from("chat_history").insert(['));
});
