/** Staging-only server adapter candidate. No credential creation, DB
 * connection establishment, listeners, deployment or activation.
 * A trusted host must supply an independently verified TLS PostgreSQL
 * connection whose sole login is the restricted ingress identity.
 */
import {createRuntimeFencedVerifier} from "./runtime-fenced-verifier.mjs";
import {validUserJwt} from "../../../supabase/functions/_shared/ctf-range-access-contract.mjs";

export const STAGING_AUTH_ISSUER="https://mhodwvypfbxafamkrgsk.supabase.co/auth/v1";
export const STAGING_AUTH_USER_URL=STAGING_AUTH_ISSUER+"/user";
export const INGRESS_LOGIN="eternyx_labs_ingress_login";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HASH=/^[a-f0-9]{64}$/;
const OWNER=/^[a-z][a-z0-9-]{2,39}$/;

// Parameters are bound by the trusted driver's query interface. No caller
// can select another statement, role, schema, connection or function.
export const PRIVATE_GRANT_SQL=String.raw`SELECT CASE WHEN
 current_user='eternyx_labs_ingress_login' AND session_user=current_user
 AND EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname=current_user
  AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)
 AND pg_catalog.pg_has_role(current_user,'eternyx_labs_ingress_call','USAGE')
 AND NOT pg_catalog.pg_has_role(current_user,'eternyx_labs_ingress_call','SET')
 AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname NOT IN(current_user,'eternyx_labs_ingress_call')
  AND pg_catalog.pg_has_role(current_user,r.oid,'MEMBER'))
 THEN eternyx_labs_assessment_private.check_runtime_grant($1::uuid,$2::uuid,$3::text,$4::text,$5::uuid,$6::text)
 ELSE false END AS authorized`;

function claims(jwt){
 if(!validUserJwt(jwt))return null;
 try{
  const payload=JSON.parse(Buffer.from(jwt.split(".")[1],"base64url").toString("utf8"));
  if(payload.iss!==STAGING_AUTH_ISSUER||payload.aud!=="authenticated"||
   payload.role!=="authenticated"||typeof payload.sub!=="string"||!UUID.test(payload.sub)||
   typeof payload.session_id!=="string"||!UUID.test(payload.session_id)||
   !Number.isSafeInteger(payload.exp)||payload.exp<=Date.now()/1000||
   payload.is_anonymous===true)return null;
  return payload;
 }catch{return null;}
}
async function readAuthBody(response){
 const limit=32768,len=response.headers.get("content-length");
 if(len!==null&&(!/^\d+$/.test(len)||Number(len)>limit)){await response.body?.cancel().catch(()=>{});throw Error("Auth response limit");}
 const reader=response.body?.getReader();if(!reader)throw Error("Missing Auth response");
 let bytes=0;const chunks=[];
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;
   if(bytes>limit)throw Error("Auth response limit");chunks.push(value);}
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
 }finally{await reader.cancel().catch(()=>{});}
}

export function createStagingAuthAdapter({publishableKey,fetcher=globalThis.fetch}={}){
 if(typeof publishableKey!=="string"||!/^sb_publishable_[A-Za-z0-9_-]{16,200}$/.test(publishableKey)||typeof fetcher!=="function")
  throw Error("Invalid staging Auth configuration");
 return async(jwt,signal)=>{
  const parsed=claims(jwt);
  if(!parsed||!signal||signal.aborted)return null;
  try{
   const response=await fetcher(STAGING_AUTH_USER_URL,{method:"GET",redirect:"error",credentials:"omit",cache:"no-store",
    headers:{apikey:publishableKey,authorization:"Bearer "+jwt,accept:"application/json"},signal});
   if(signal.aborted||response.status!==200||response.redirected||response.headers.has("location")||
    (response.url&&response.url!==STAGING_AUTH_USER_URL)||!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??"")){
    await response.body?.cancel().catch(()=>{});return null;
   }
   const user=await readAuthBody(response);
   // Claims are never sufficient for authorization: the trusted Auth
   // endpoint must verify the JWT and return the same nonanonymous user.
   if(signal.aborted||parsed.exp<=Date.now()/1000||user?.id!==parsed.sub||
    user.is_anonymous!==false||user.role!=="authenticated")return null;
   return Object.freeze({id:user.id,is_anonymous:false});
  }catch{return null;}
 };
}

export function createPrivateGrantAdapter({query}={}){
 if(typeof query!=="function")throw Error("Missing trusted database query adapter");
 return async(p,signal)=>{
  if(!signal||signal.aborted||!p||Object.keys(p).length!==6||
   ![p.p_session,p.p_user,p.p_worker_fence].every(v=>typeof v==="string"&&UUID.test(v))||
   typeof p.p_token_hash!=="string"||!HASH.test(p.p_token_hash)||
   typeof p.p_worker_owner!=="string"||!OWNER.test(p.p_worker_owner)||
   p.p_instance!=="cr-"+p.p_session.replaceAll("-",""))return false;
  try{
   const result=await query(PRIVATE_GRANT_SQL,[p.p_session,p.p_user,p.p_token_hash,p.p_worker_owner,p.p_worker_fence,p.p_instance],signal);
   return !signal.aborted&&Array.isArray(result?.rows)&&result.rows.length===1&&
    Object.keys(result.rows[0]??{}).length===1&&result.rows[0]?.authorized===true;
  }catch{return false;}
 };
}

export function createStagingCredentialedVerifier({binding,publishableKey,query,fetcher,timeoutMs}={}){
 return createRuntimeFencedVerifier({binding,timeoutMs,
  authenticate:createStagingAuthAdapter({publishableKey,fetcher}),
  checkRuntimeGrant:createPrivateGrantAdapter({query})});
}
