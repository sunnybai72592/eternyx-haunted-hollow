// Provider data is untrusted. Never forward raw SSE, reasoning or error payloads.
export const STREAM_LIMIT_BYTES=512*1024;
const EVENT_LIMIT=128*1024;
const MAX_EVENTS=16384;
export async function readChatCompletionStream(response,{onDelta=()=>{},maxBytes=STREAM_LIMIT_BYTES}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>STREAM_LIMIT_BYTES)throw Error("Invalid stream budget");
 const type=response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
 if(type!=="text/event-stream"||!response.body)throw Error("Invalid streaming response");
 const reader=response.body.getReader();
 const decoder=new TextDecoder("utf-8",{fatal:true});
 let bytes=0,buffer="",data=[],eventSize=0,events=0,output="",finished=false,done=false;
 const dispatch=()=>{
  if(!data.length)return;
  const payload=data.join("\n");data=[];eventSize=0;
  if(++events>MAX_EVENTS||done)throw Error("Invalid stream sequence");
  if(payload==="[DONE]"){
   if(!finished||!output.trim())throw Error("Incomplete streamed completion");
   done=true;return;
  }
  const frame=JSON.parse(payload);
  if(!frame||typeof frame!=="object"||frame.error||!Array.isArray(frame.choices)||frame.choices.length>1)throw Error("Invalid completion event");
  if(!frame.choices.length)return; // Optional usage-only frame.
  const choice=frame.choices[0];
  if(!choice||choice.index!==0||finished||!choice.delta||typeof choice.delta!=="object"||Array.isArray(choice.delta))throw Error("Invalid choice sequence");
  if(choice.delta.tool_calls||choice.delta.function_call)throw Error("Unsupported tool delta");
  const content=choice.delta.content;
  if(content!==undefined&&content!==null&&typeof content!=="string")throw Error("Invalid content delta");
  // Ignore reasoning and metadata: only public answer content is returned.
  if(content){output+=content;onDelta(content);}
  if(choice.finish_reason!==undefined&&choice.finish_reason!==null){
   // Do not present a token-limit truncation as a completed answer.
   if(choice.finish_reason!=="stop")throw Error("Unsuccessful stream finish");
   finished=true;
  }
 };
 const line=value=>{
  if(value===""){dispatch();return;}
  if(value.startsWith(":"))return;
  if(value.startsWith("data:")){
   const part=value.slice(5).replace(/^ /,"");
   eventSize+=part.length+1;
   if(eventSize>EVENT_LIMIT)throw Error("Oversized SSE event");
   data.push(part);return;
  }
  // No custom event or retry semantics in the provider protocol.
  throw Error("Unsupported SSE field");
 };
 const drain=final=>{
  let cursor=0;
  for(let i=0;i<buffer.length;i++){
   const char=buffer[i];
   if(char!=="\n"&&char!=="\r")continue;
   if(char==="\r"&&i===buffer.length-1&&!final)break;
   line(buffer.slice(cursor,i));
   if(char==="\r"&&buffer[i+1]==="\n")i++;
   cursor=i+1;
  }
  buffer=buffer.slice(cursor);
  if(buffer.length>EVENT_LIMIT)throw Error("Oversized SSE line");
 };
 try{
  while(!done){
   const chunk=await reader.read();
   if(chunk.done){
    buffer+=decoder.decode();drain(true);
    if(!done||buffer.length||data.length)throw Error("Truncated completion stream");
    break;
   }
   bytes+=chunk.value.byteLength;
   if(bytes>maxBytes)throw Error("Oversized completion stream");
   buffer+=decoder.decode(chunk.value,{stream:true});
   drain(false);
   if(done){
    buffer+=decoder.decode();
    if(buffer.length||data.length)throw Error("Unexpected trailing stream data");
   }
  }
  return output.trim();
 }finally{
  // Don't await a potentially stalled upstream cancellation.
  void reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
}
