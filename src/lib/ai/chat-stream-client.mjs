const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BYTES=1024*1024,MAX_FRAMES=16384;
export class ChatStreamError extends Error{
 constructor(code="CHAT_OUTCOME_UNCONFIRMED",status=503){
  super("Stream outcome requires review");this.name="ChatStreamError";this.code=code;this.status=status;
 }
}
// Shared browser/Node Web Streams parser. Deltas are provisional: no saved
// result until a matching terminal receipt AND clean EOF have been validated.
export async function readDeliveredChatStream(response,{requestId,onDelta=()=>{}}={}){
 if(typeof requestId!=="string"||!UUID.test(requestId)||!response.ok||
  response.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/x-ndjson"||!response.body)
  throw new ChatStreamError();
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
 let total=0,frames=0,deltaCount=0,buffer="",output="",terminal=null;
 function processLine(line){
  if(!line||terminal||++frames>MAX_FRAMES)throw new ChatStreamError();
  const frame=JSON.parse(line);
  if(!frame||typeof frame!=="object"||Array.isArray(frame)||frame.requestId!==requestId)throw new ChatStreamError();
  if(frame.type==="delta"){
   if(typeof frame.content!=="string"||!frame.content.length)throw new ChatStreamError();
   output+=frame.content;deltaCount++;onDelta(frame.content);return;
  }
  if(frame.type==="saved"){
   if(!deltaCount||typeof frame.sessionId!=="string"||!UUID.test(frame.sessionId)||
     typeof frame.response!=="string"||!frame.response.trim()||output.trim()!==frame.response)
     throw new ChatStreamError();
   terminal={success:true,sessionId:frame.sessionId,response:frame.response,deltaCount};return;
  }
  if(frame.type==="error"){
   if(!Number.isInteger(frame.status)||frame.status<400||frame.status>599||
     typeof frame.code!=="string"||!/^[A-Z_]{1,100}$/.test(frame.code))throw new ChatStreamError();
   terminal={error:new ChatStreamError(frame.code,frame.status)};return;
  }
  throw new ChatStreamError();
 }
 try{
  for(;;){
   const chunk=await reader.read();
   if(chunk.done){buffer+=decoder.decode();break;}
   total+=chunk.value.byteLength;
   if(total>MAX_BYTES)throw new ChatStreamError();
   buffer+=decoder.decode(chunk.value,{stream:true});
   let end;
   while((end=buffer.indexOf("\n"))>=0){processLine(buffer.slice(0,end));buffer=buffer.slice(end+1);}
  }
  if(buffer.length||!terminal)throw new ChatStreamError();
  if(terminal.error)throw terminal.error;
  return terminal;
 }catch(error){
  if(error instanceof ChatStreamError)throw error;
  throw new ChatStreamError();
 }finally{
  void reader.cancel().catch(()=>{});reader.releaseLock();
 }
}
