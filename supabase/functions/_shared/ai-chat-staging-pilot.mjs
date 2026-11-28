export const AI_CHAT_STAGING_URL="https://mhodwvypfbxafamkrgsk.supabase.co";
const identities=new Set(["ai-chat-staging-a@example.com","ai-chat-staging-b@example.com"]);

/** Server-only staging pilot admission, independent of the credit ledger.
 * Do not enable the switch until separately approved. Non-staging deployments
 * retain their existing authenticated entitlement admission.
 */
export function stagingPilotDenial({projectUrl,activation,user,documentId}){
  if(projectUrl!==AI_CHAT_STAGING_URL)return null;
  if(documentId)return {status:403,code:"AI_CHAT_STAGING_TEXT_ONLY",error:"Document chat is not enabled in the staging pilot."};
  if(activation!=="APPROVED_STAGING_TEXT_PILOT")return {status:503,code:"AI_CHAT_STAGING_DORMANT",error:"Staging AI inference has not been activated."};
  if(!identities.has(user?.email)||user?.app_metadata?.eternyx_fixture!=="phase33-ai-chat-fixture"||user?.is_anonymous===true)
    return {status:403,code:"AI_CHAT_STAGING_FIXTURE_REQUIRED",error:"The staging pilot requires a dedicated test account."};
  return null;
}

/** Distinct ordered timestamps within one atomically inserted message pair.
 * This does not serialize separate concurrent turns from different devices.
 */
export function orderedTurnTimestamps(now=Date.now()){
  if(!Number.isSafeInteger(now)||now<0||now>=8640000000000000)throw new Error("Invalid turn time");
  return {userAt:new Date(now).toISOString(),assistantAt:new Date(now+1).toISOString()};
}
