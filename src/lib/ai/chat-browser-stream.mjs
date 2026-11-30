import {readDeliveredChatStream,ChatStreamError} from "./chat-stream-client.mjs";
export const STAGING_CHAT_URL="https://mhodwvypfbxafamkrgsk.supabase.co";
export const FIXTURE_EMAIL="ai-chat-staging-a@example.com";
const uuid=value=>typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
export const validBrowserRequestId=uuid;
export function browserStreamEnabled({url,textOnly,flag}){
 return url===STAGING_CHAT_URL&&textOnly===true&&flag==="true";
}
export function isBrowserStreamFixture(user,uid){
 return uuid(uid)&&user?.id===uid&&user?.email===FIXTURE_EMAIL&&user?.app_metadata?.eternyx_fixture==="phase33-ai-chat-fixture"&&user?.is_anonymous!==true;
}
export const browserStreamPrompt=requestId=>"Return this exact synthetic marker and nothing else: ETERNYX-STAGING-"+requestId;
/** Exact staging endpoint, explicit synthetic request, public key + owner bearer.
 * Never retries or falls back to a second inference request.
 */
export async function requestBrowserStream({url,key,user,uid,token,requestId,signal,onDelta=()=>{},isCurrent=()=>false},fetcher=fetch){
 if(url!==STAGING_CHAT_URL||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key??"")||
 !isBrowserStreamFixture(user,uid)||typeof token!=="string"||!token||!uuid(requestId)||!signal||signal.aborted||!isCurrent())
  throw new ChatStreamError("BROWSER_STREAM_NOT_ADMITTED",403);
 const response=await fetcher(STAGING_CHAT_URL+"/functions/v1/eternyx-ai-chat",{
  method:"POST",headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},
  body:JSON.stringify({requestId,message:browserStreamPrompt(requestId),responseMode:"ndjson"}),
  signal,redirect:"error",cache:"no-store",credentials:"omit",
 });
 if(!response.ok){
  // Non-200 admission failures contain no streamed answer. Preserve receipt
  // for any unknown outcome rather than claiming that no credit was used.
  void response.body?.cancel().catch(()=>{});
  throw new ChatStreamError("CHAT_OUTCOME_UNCONFIRMED",response.status);
 }
 const result=await readDeliveredChatStream(response,{requestId,onDelta:content=>{
  if(!isCurrent()||signal.aborted)throw new ChatStreamError();
  onDelta(content);
 }});
 if(!isCurrent()||signal.aborted||result.response!=="ETERNYX-STAGING-"+requestId)throw new ChatStreamError();
 return result;
}
