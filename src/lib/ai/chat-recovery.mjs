const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const key=uid=>"eternyx.ai.pending."+uid;
export const HISTORY_PAGE_SIZE=50;
export const HISTORY_MAX_SIZE=500;
export function receiptStorage(){try{return globalThis.sessionStorage;}catch{return null;}}
export function readPendingReceipt(storage,uid){
 if(!UUID.test(uid))return null;
 try{
  const value=JSON.parse(storage.getItem(key(uid))||"null");
  return value&&UUID.test(value.requestId)&&value.owner===uid&&
    (value.sessionId===null||UUID.test(value.sessionId))?
    {requestId:value.requestId,sessionId:value.sessionId}:null;
 }catch{return null;}
}
export function savePendingReceipt(storage,uid,receipt){
 if(!UUID.test(uid)||!UUID.test(receipt.requestId)||!(receipt.sessionId===null||UUID.test(receipt.sessionId)))return false;
 try{storage.setItem(key(uid),JSON.stringify({owner:uid,requestId:receipt.requestId,sessionId:receipt.sessionId}));return true;}catch{return false;}
}
export function clearPendingReceipt(storage,uid,requestId){
 if(readPendingReceipt(storage,uid)?.requestId!==requestId)return false;
 try{storage.removeItem(key(uid));return true;}catch{return false;}
}
/** Only errors known to occur before provider invocation permit immediate edit/retry.
 * All ambiguous transport, persistence, provider and duplicate failures stay locked.
 */
export function classifyChatFailure(status,code){
 if(code==="AI_CHAT_STAGING_DORMANT"||code==="AI_CHAT_STAGING_TEXT_ONLY"||code==="AI_CHAT_STAGING_FIXTURE_REQUIRED"||code==="AI_CHAT_STAGING_REQUEST_NOT_APPROVED")
  return {uncertain:false,message:"Staging inference is disabled or not approved."};
 if(status===401)return {uncertain:false,message:"Please sign in again before sending a message."};
 if(status===402&&code==="INSUFFICIENT_CREDITS")return {uncertain:false,message:"Your account has insufficient chat credits."};
 if(status===403&&code==="FEATURE_NOT_ENTITLED")return {uncertain:false,message:"AI Chat is not enabled for your current plan."};
 if(status===422&&code==="NO_DOCUMENT_EVIDENCE")return {uncertain:false,message:"No matching document evidence was found."};
 if(status===409&&code==="DOCUMENT_NOT_READY")return {uncertain:false,message:"The selected document is not ready."};
 return {uncertain:true,message:"The request outcome is unconfirmed. Review saved conversations and credit activity before another send. No automatic retry was made."};
}
export function historyPage(rows,limit=HISTORY_PAGE_SIZE){
 const size=Number.isSafeInteger(limit)?Math.min(HISTORY_MAX_SIZE,Math.max(HISTORY_PAGE_SIZE,limit)):HISTORY_PAGE_SIZE;
 const valid=Array.isArray(rows)?rows:[];
 return {messages:valid.slice(0,size).reverse(),hasOlder:valid.length>size};
}
