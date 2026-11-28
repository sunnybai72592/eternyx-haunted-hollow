import {pathToFileURL} from "node:url";
import {AI_CHAT_STAGING_URL,FIXTURE_A,FIXTURE_B,validPilotUuid,pilotPrompt,pilotMarker} from "../supabase/functions/_shared/ai-chat-staging-pilot.mjs";
const gate=(ok,label)=>{if(!ok)throw Error("One-shot acceptance blocked: "+label);};
export function oneShotConfig(env){
 gate(env.AI_CHAT_STAGING_URL===AI_CHAT_STAGING_URL,"wrong target");
 gate(env.AI_CHAT_ONE_SHOT_APPROVAL==="APPROVE_ONE_POTENTIALLY_BILLABLE_SYNTHETIC_REQUEST","explicit cost approval required");
 gate(validPilotUuid(env.AI_CHAT_APPROVED_REQUEST_ID)&&validPilotUuid(env.AI_CHAT_APPROVED_USER_ID),"approved request and identity required");
 const key=env.AI_CHAT_STAGING_PUBLIC_KEY??"";
 gate(/^sb_publishable_[A-Za-z0-9_-]+$/.test(key),"staging publishable key required");
 const passwords=[env.AI_CHAT_FIXTURE_A_PASSWORD,env.AI_CHAT_FIXTURE_B_PASSWORD];
 gate(passwords.every(v=>typeof v==="string"&&v.length>=24&&v.length<=128)&&passwords[0]!==passwords[1],"distinct fixture passwords required");
 return {key,passwords,requestId:env.AI_CHAT_APPROVED_REQUEST_ID,userId:env.AI_CHAT_APPROVED_USER_ID};
}
export async function runOneShot(c,fetcher=fetch,log=console.log){
 const ask=async(path,token,body)=>{
  const response=await fetcher(AI_CHAT_STAGING_URL+path,{method:body===undefined?"GET":"POST",headers:{apikey:c.key,...(token?{Authorization:"Bearer "+token}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:"error",signal:AbortSignal.timeout(45000)});
  let data=null;try{data=await response.json();}catch{}
  return {status:response.status,data};
 };
 const check=(ok,label)=>{gate(ok,label);log("PASS "+label);};
 const login=async(email,password)=>{
  const s=await ask("/auth/v1/token?grant_type=password",null,{email,password});
  const token=s.data?.access_token;
  gate(s.status===200&&typeof token==="string","fixture login");
  const u=await ask("/auth/v1/user",token);
  gate(u.status===200&&validPilotUuid(u.data?.id)&&u.data?.email===email&&u.data?.app_metadata?.eternyx_fixture==="phase33-ai-chat-fixture"&&u.data?.is_anonymous!==true,"verified dedicated identity");
  return {id:u.data.id,token};
 };
 const a=await login(FIXTURE_A,c.passwords[0]),b=await login(FIXTURE_B,c.passwords[1]);
 check(a.id===c.userId&&a.id!==b.id,"approved account A and distinct account B");
 const endpoint="/functions/v1/eternyx-ai-chat";
 const payload={requestId:c.requestId,message:pilotPrompt(c.requestId)};
 log("Approved reconciliation request ID: "+c.requestId);
 // No automatic retry even on timeout or persistence uncertainty.
 const result=await ask(endpoint,a.token,payload);
 check(result.status===200&&result.data?.success===true&&validPilotUuid(result.data?.sessionId)&&result.data?.response?.trim()===pilotMarker(c.requestId),"real provider returned exact synthetic marker");
 const sessionId=result.data.sessionId;
 log("Reconciliation session ID: "+sessionId);
 const suffix="?session_id=eq."+sessionId+"&select=role,content,created_at&order=created_at.asc";
 const history=await ask("/rest/v1/chat_history"+suffix,a.token);
 check(history.status===200&&Array.isArray(history.data)&&history.data.length===2&&history.data[0].role==="user"&&history.data[0].content===payload.message&&history.data[1].role==="assistant"&&history.data[1].content===result.data.response&&Date.parse(history.data[0].created_at)<Date.parse(history.data[1].created_at),"owner recovers ordered exact persisted pair");
 const other=await ask("/rest/v1/chat_history"+suffix,b.token);
 check(other.status===200&&Array.isArray(other.data)&&other.data.length===0,"other account cannot read history");
 const otherSession=await ask("/rest/v1/conversation_sessions?id=eq."+sessionId+"&select=id",b.token);
 check(otherSession.status===200&&Array.isArray(otherSession.data)&&otherSession.data.length===0,"other account cannot read session");
 const replay=await ask(endpoint,a.token,payload);
 check(replay.status===409&&replay.data?.code==="REQUEST_ALREADY_PROCESSED","durable claim rejects exact replay");
 const denied=await ask(endpoint,b.token,payload);
 check(denied.status===403&&denied.data?.code==="AI_CHAT_STAGING_FIXTURE_REQUIRED","account B cannot reuse approved request");
 const final=await ask("/rest/v1/chat_history"+suffix,a.token);
 check(final.status===200&&JSON.stringify(final.data)===JSON.stringify(history.data),"no extra messages after negative probes");
 log("Provider billing, ledger reconciliation and explicit disarm still required.");
 return {requestId:c.requestId,sessionId};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{await runOneShot(oneShotConfig(process.env));}catch(error){
  console.error(error instanceof Error&&error.message.startsWith("One-shot acceptance blocked: ")?error.message:"One-shot stopped; do not retry. Reconcile ledger and provider usage, then disarm.");
  process.exitCode=1;
 }
}
