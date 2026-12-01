/** Runtime-fenced ingress candidate; no listener, credentials, activation or
 * legacy grant fallback. Trusted operator supplies one immutable runtime
 * binding, a verified Auth adapter, and a private scoped database adapter.
 * This module does not itself establish host provenance or deploy an endpoint.
 */
import {validAccessToken,validUserJwt,hashAccessToken} from "../../../supabase/functions/_shared/ctf-range-access-contract.mjs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OWNER=/^[a-z][a-z0-9-]{2,39}$/;
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const bindings=new WeakMap();
export function isRuntimeFencedVerifierFor(verifier,sessionId){
 return bindings.has(verifier)&&bindings.get(verifier)===sessionId;
}
export function createRuntimeFencedVerifier({binding,authenticate,checkRuntimeGrant,timeoutMs=3000}={}){
 if(!exact(binding,["sessionId","workerOwner","workerFence","instanceRef"])||
   typeof binding.sessionId!=="string"||!UUID.test(binding.sessionId)||
   typeof binding.workerOwner!=="string"||!OWNER.test(binding.workerOwner)||
   typeof binding.workerFence!=="string"||!UUID.test(binding.workerFence)||
   binding.instanceRef!=="cr-"+binding.sessionId.replaceAll("-","")||
   typeof authenticate!=="function"||typeof checkRuntimeGrant!=="function"||
   !Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>3000)throw Error("Invalid trusted runtime verifier binding");
 const fixed=Object.freeze({...binding});
 const verifier=Object.freeze({async check(sessionId,accessToken,userJwt){
  if(sessionId!==fixed.sessionId||!validAccessToken(accessToken)||!validUserJwt(userJwt))return false;
  const controller=new AbortController();
  const deadline=performance.now()+timeoutMs;
  const fresh=()=>!controller.signal.aborted&&performance.now()<deadline;
  let timer;
  try{
   const expired=new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(false);},timeoutMs);});
   const checked=(async()=>{
    const identity=await authenticate(userJwt,controller.signal);
    if(!fresh()||identity?.is_anonymous!==false||typeof identity.id!=="string"||!UUID.test(identity.id))return false;
    const tokenHash=await hashAccessToken(accessToken);
    if(!fresh())return false;
    const result=await checkRuntimeGrant(Object.freeze({
     p_session:fixed.sessionId,p_user:identity.id,p_token_hash:tokenHash,
     p_worker_owner:fixed.workerOwner,p_worker_fence:fixed.workerFence,p_instance:fixed.instanceRef
    }),controller.signal);
    return fresh()&&result===true;
   })();
   return await Promise.race([checked,expired])===true&&fresh();
  }catch{return false;}
  finally{clearTimeout(timer);controller.abort();}
 }});
 bindings.set(verifier,fixed.sessionId);
 return verifier;
}
