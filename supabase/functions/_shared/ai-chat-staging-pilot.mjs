export const AI_CHAT_STAGING_URL="https://mhodwvypfbxafamkrgsk.supabase.co";
export const ONE_SHOT_ACTIVATION="APPROVED_ONE_SYNTHETIC_CHAT";
export const FIXTURE_A="ai-chat-staging-a@example.com";
export const FIXTURE_B="ai-chat-staging-b@example.com";
export const validPilotUuid=value=>typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
export const pilotMarker=requestId=>"ETERNYX-STAGING-"+requestId;
export const pilotPrompt=requestId=>"Return this exact synthetic marker and nothing else: "+pilotMarker(requestId);
const deny=(status,code,error)=>({status,code,error});

/** Exactly one explicitly approved request identity. The existing durable
 * credit RPC claims (user_id, request_id) atomically BEFORE provider execution.
 * A replay can never consume another inference attempt, including after refund.
 * No preexisting conversation/document context is allowed.
 */
export function stagingPilotDenial({projectUrl,activation,user,documentId,sessionId,requestId,message,approvedRequestId,approvedUserId,expiresAt,now=Date.now()}){
  if(projectUrl!==AI_CHAT_STAGING_URL)return null;
  if(documentId)return deny(403,"AI_CHAT_STAGING_TEXT_ONLY","Document chat is not enabled in the staging pilot.");
  if(activation!==ONE_SHOT_ACTIVATION)return deny(503,"AI_CHAT_STAGING_DORMANT","Staging AI inference has not been activated.");
  const expiry=typeof expiresAt==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(expiresAt)?Date.parse(expiresAt):NaN;
  if(!Number.isFinite(expiry)||!Number.isFinite(now)||expiry<=now||expiry-now>15*60*1000||!validPilotUuid(approvedRequestId)||!validPilotUuid(approvedUserId))
    return deny(503,"AI_CHAT_STAGING_DORMANT","Staging one-shot approval is absent or expired.");
  if(user?.id!==approvedUserId||user?.email!==FIXTURE_A||user?.app_metadata?.eternyx_fixture!=="phase33-ai-chat-fixture"||user?.is_anonymous===true)
    return deny(403,"AI_CHAT_STAGING_FIXTURE_REQUIRED","The staging pilot requires the approved dedicated test account.");
  if(sessionId||requestId!==approvedRequestId||message!==pilotPrompt(approvedRequestId))
    return deny(403,"AI_CHAT_STAGING_REQUEST_NOT_APPROVED","Only the approved synthetic request is admitted.");
  return null;
}

/** Distinct ordered timestamps within one atomically inserted message pair.
 * This does not serialize separate concurrent turns from different devices.
 */
export function orderedTurnTimestamps(now=Date.now()){
  if(!Number.isSafeInteger(now)||now<0||now>=8640000000000000)throw new Error("Invalid turn time");
  return {userAt:new Date(now).toISOString(),assistantAt:new Date(now+1).toISOString()};
}
