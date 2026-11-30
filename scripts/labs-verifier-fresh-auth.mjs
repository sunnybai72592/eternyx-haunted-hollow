#!/usr/bin/env node
// Two ordinary staging sign-ins; no valid grant, issuance, or activation.
import {randomBytes} from "node:crypto";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {acquireFreshLabsConfig,validateAuthInputs,AUTH_APPROVAL} from "./labs-staging-fresh-auth.mjs";
import {parseRangeSessionsResponse} from "../src/lib/eternyxRangeSessionClient.mjs";
import {RangeAccessVerifier,STAGING_VERIFIER_URL} from "../infrastructure/cyber-range/ingress/server.mjs";
export const APPROVAL="I_APPROVE_TWO_LABS_SIGNINS_AND_DORMANT_VERIFIER_CHECKS";
const MISSING="ffffffff-ffff-4fff-8fff-ffffffffffff";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=code=>{throw Error("labs_verifier_fresh_"+code);};
export function validate(env){
 if(env.ETERNYX_LABS_VERIFIER_CONSENT!==APPROVAL)fail("approval_required");
 const selected={...env,ETERNYX_LABS_AUTH_CONSENT:AUTH_APPROVAL};
 validateAuthInputs(selected);
 return selected;
}
async function read(res,limit=32768){
 if(!res||res.redirected||res.headers.has("location")||
   !/^application\/json(?:\s*;|$)/i.test(res.headers.get("content-type")??""))fail("response_contract");
 const length=res.headers.get("content-length");
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))fail("response_size");
 const reader=res.body?.getReader();if(!reader)fail("response_body");
 let size=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;
  size+=value.byteLength;if(size>limit)fail("response_size");chunks.push(value);
 }}finally{await reader.cancel().catch(()=>{});}
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}catch{fail("response_json");}
}
const noStore=res=>/\bno-store\b/i.test(res.headers.get("cache-control")??"");
const subject=token=>JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8")).sub;
export async function runFresh(env,fetcher=globalThis.fetch,now=()=>Math.floor(Date.now()/1000)){
 const cfg=await acquireFreshLabsConfig(validate(env),fetcher,now);
 const accounts=[];
 let reads=0,probes=0;
 for(const token of [cfg.tokenA,cfg.tokenB]){
  const headers={apikey:cfg.publicKey,Authorization:"Bearer "+token,Accept:"application/json"};
  const common={headers,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(10000)};
  const auth=await fetcher(cfg.origin+"/auth/v1/user",{...common,method:"GET"});reads++;
  const user=await read(auth);
  if(auth.status!==200||!UUID.test(user?.id??"")||user.id!==subject(token)||user.is_anonymous!==false)fail("identity");
  const sessions=await fetcher(cfg.origin+"/functions/v1/ctf-range-control",{...common,method:"POST",
   headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({action:"sessions"})});reads++;
  if(sessions.status!==200||!noStore(sessions))fail("inventory");
  let rows;try{rows=parseRangeSessionsResponse(await read(sessions));}catch{fail("inventory");}
  if(rows.some(x=>["queued","provisioning","running","stopping"].includes(x.status)))fail("active_session");
  const fixtures=rows.filter(x=>x.status==="stopped"&&x.started_at===null);
  if(fixtures.length!==1||fixtures[0].id===MISSING)fail("fixture");
  accounts.push({id:user.id,token,session:fixtures[0].id,rows});
 }
 const [a,b]=accounts;
 if(a.id===b.id||a.rows.some(x=>x.id===b.session)||b.rows.some(x=>x.id===a.session))fail("owner_isolation");
 // Synthetic proxy secret is deliberately not configured on the server.
 // Synthetic opaque grant was never issued, so even an accidentally unlocked
 // endpoint cannot authorize it except with cryptographically negligible odds.
 // Only the exact dormant 503 response counts, not a generic network failure.
 const proxy=randomBytes(32).toString("hex");
 const checks=[];
 for(const [index,account,other] of [[0,a,b],[1,b,a]]){
  for(const [label,id] of [["own",account.session],["foreign",other.session],["missing",MISSING]]){
   const grant="rx_"+randomBytes(32).toString("hex");
   let exactLock=false;
   const verifier=new RangeAccessVerifier(STAGING_VERIFIER_URL,proxy,async(url,opts)=>{
    if(url!==cfg.origin+"/functions/v1/ctf-range-access-check"||opts.method!=="POST"||
      opts.redirect!=="error"||opts.headers["x-range-user-jwt"]!==account.token||
      opts.headers["x-range-proxy-token"]!==proxy)fail("request_contract");
    const body=JSON.parse(opts.body);
    if(Object.keys(body).length!==3||body.action!=="check"||body.sessionId!==id||body.accessToken!==grant)fail("request_contract");
    probes++;
    const res=await fetcher(url,opts);
    const payload=await read(res,1024);
    if(res.status!==503||!noStore(res)||res.headers.get("x-content-type-options")!=="nosniff"||
      !payload||Array.isArray(payload)||Object.keys(payload).length!==1||payload.authorized!==false)fail("dormant_response");
    exactLock=true;
    return new Response(JSON.stringify(payload),{status:res.status,headers:res.headers});
   });
   let denied=false;
   try{await verifier.check(id,grant,account.token);}catch{denied=true;}
   if(!denied||!exactLock)fail("verifier_lock");
   checks.push({owner:index===0?"a":"b",scope:label,passed:true,status:503});
  }
 }
 return {schema:"eternyx.labs.fresh-dormant-verifier.v1",projectRef:cfg.ref,observedAt:new Date().toISOString(),
  ordinaryAuthSessionsCreated:2,identityAndInventoryReads:reads,dormantVerifierProbes:probes,checks,
  realAccountIdentityVerified:true,distinctStoppedSessionFixturesVerified:true,
  syntheticProxyCredential:true,syntheticUnissuedGrants:true,validProxyCredentialVerified:false,
  activeGrantAuthorizationVerified:false,hostedLearnerAcceptanceVerified:false,
  grantsIssued:0,accountsCreated:0,credentialsPersistedByRunner:false,providerActivationAllowed:false,productionReleaseReady:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  if(process.argv.length!==3||!["--run","--check-config"].includes(process.argv[2]))fail("arguments");
  if(process.argv[2]==="--check-config"){validate(process.env);console.log("Staging verifier config accepted; zero network requests.");}
  else console.log(JSON.stringify(await runFresh(process.env),null,2));
 }catch(e){console.error(/^labs_(auth|staging|verifier_fresh)_[a-z_]+$/.test(e?.message??"")?e.message:"labs_verifier_fresh_failed");process.exitCode=1;}
}
