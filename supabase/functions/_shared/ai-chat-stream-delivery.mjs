// Provider answer content only; never serialize upstream metadata, credentials or errors.
const LIMIT=1024*1024;
const MAX_FRAMES=16384;
export function deliverChatStream(run,requestId,corsHeaders){
 const encoder=new TextEncoder();
 let disconnected=false,total=0,frames=0;
 const body=new ReadableStream({
  start(controller){
   const emit=frame=>{
    if(disconnected)return;
    const bytes=encoder.encode(JSON.stringify({requestId,...frame})+"\n");
    if(++frames>MAX_FRAMES||total+bytes.length>LIMIT||controller.desiredSize!==null&&controller.desiredSize<=-LIMIT){
     disconnected=true;controller.error(Error("Stream delivery exceeded its budget"));return;
    }
    total+=bytes.length;
    try{controller.enqueue(bytes);}catch{disconnected=true;}
   };
   // Disconnects stop delivery, not the already admitted provider operation.
   // Runtime termination may still leave an uncertain claim: never retry.
   void (async()=>{
    try{
     const result=await run(content=>emit({type:"delta",content}));
     if(disconnected)return;
     const value=await result.json();
     if(result.ok&&value?.success===true&&typeof value.response==="string"&&typeof value.sessionId==="string"){
      emit({type:"saved",sessionId:value.sessionId,response:value.response});
     }else{
      emit({type:"error",status:result.status,code:typeof value?.code==="string"&&/^[A-Z_]{1,100}$/.test(value.code)?value.code:"CHAT_OUTCOME_UNCONFIRMED"});
     }
    }catch{
     emit({type:"error",status:503,code:"CHAT_OUTCOME_UNCONFIRMED"});
    }finally{if(!disconnected){disconnected=true;controller.close();}}
   })();
  },
  cancel(){disconnected=true;}
 },{highWaterMark:65536,size:chunk=>chunk.byteLength});
 return new Response(body,{status:200,headers:{...corsHeaders,"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"no-store, no-transform","X-Content-Type-Options":"nosniff"}});
}
