import {pathToFileURL} from "node:url";
import {oneShotConfig,runOneShot} from "./ai-chat-staging-one-shot.mjs";
import {AI_CHAT_STAGING_URL,pilotPrompt} from "../supabase/functions/_shared/ai-chat-staging-pilot.mjs";
import {readDeliveredChatStream} from "../src/lib/ai/chat-stream-client.mjs";
export async function runStreamingAcceptance(env,fetcher=fetch,log=console.log){
 if(env.AI_CHAT_STREAM_APPROVAL!=="APPROVE_ONE_POTENTIALLY_BILLABLE_STREAMING_REQUEST")throw Error("Separate streaming approval required");
 const config=oneShotConfig(env);
 let submitted=false,validated=false;
 const result=await runOneShot(config,async(url,init)=>{
  // Exactly the first admitted synthetic request requests NDJSON. Existing
  // replay and cross-account probes remain unchanged and cannot add inference.
  if(url!==AI_CHAT_STAGING_URL+"/functions/v1/eternyx-ai-chat"||submitted)return fetcher(url,init);
  const payload=JSON.parse(init.body);
  if(payload.requestId!==config.requestId||payload.message!==pilotPrompt(config.requestId))throw Error("Unexpected streaming request");
  submitted=true;
  const response=await fetcher(url,{...init,body:JSON.stringify({...payload,responseMode:"ndjson"})});
  if(!response.ok)return response;
  let deltas=0;
  const saved=await readDeliveredChatStream(response,{requestId:config.requestId,onDelta:()=>{deltas++;}});
  if(!deltas||saved.deltaCount!==deltas)throw Error("No validated streamed deltas");
  validated=true;
  log("PASS received provisional deltas and validated saved terminal receipt");
  return new Response(JSON.stringify(saved),{headers:{"Content-Type":"application/json"}});
 },log);
 if(!submitted||!validated)throw Error("Streaming acceptance not completed");
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{await runStreamingAcceptance(process.env);}catch{
  console.error("Streaming acceptance stopped. Do not retry; reconcile the claim, ledger, saved history and provider usage, then disarm.");
  process.exitCode=1;
 }
}
