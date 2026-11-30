#!/usr/bin/env node
// Read-only, fixed-scope staging acceptance. Never submit, issue grants or activate.
import {validateLabsStagingConfig,LABS_STAGING_REF} from "../src/lib/eternyxLabsStagingReadiness.mjs";
import {parseRangeSessionsResponse} from "../src/lib/eternyxRangeSessionClient.mjs";
import {fileURLToPath} from "node:url";
import path from "node:path";
export const APPROVAL="I_APPROVE_LABS_DORMANT_ASSESSMENT_READONLY";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TABLES=["ctf_http_assessment_policy","ctf_http_assessment_observations","ctf_http_assessment_results"];
const MISSING="ffffffff-ffff-4fff-8fff-ffffffffffff";
const ENDPOINT="/functions/v1/ctf-range-assessment";
const verified=new WeakSet();
const fail=code=>{throw Error("labs_assessment_staging_"+code)};
export function configFromEnv(env){
 if(env.ETERNYX_LABS_STAGING_CONSENT!==APPROVAL)fail("approval_required");
 const cfg=validateLabsStagingConfig({...env,ETERNYX_LABS_STAGING_CONSENT:"I_APPROVE_LABS_READONLY_STAGING"});
 verified.add(cfg);return cfg;
}
async function read(response){
 if(response.redirected||response.headers.get("location")!==null)fail("redirect");
 const length=response.headers.get("content-length");
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>32768))fail("response_size");
 const reader=response.body?.getReader();const chunks=[];let size=0;
 if(reader){try{for(;;){const item=await reader.read();if(item.done)break;
  if(!(item.value instanceof Uint8Array))fail("response_chunk");
  size+=item.value.length;if(size>32768)fail("response_size");chunks.push(item.value);
 }}finally{await reader.cancel().catch(()=>{});}}
 const bytes=new Uint8Array(size);let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 if(!size)return null;
 if(!/application\/json/i.test(response.headers.get("content-type")??""))fail("response_type");
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{fail("response_json");}
}
const exact=(data,expected)=>!!data&&typeof data==="object"&&!Array.isArray(data)&&
 Object.keys(data).length===Object.keys(expected).length&&Object.entries(expected).every(([k,v])=>data[k]===v);
export async function run(cfg,fetcher=globalThis.fetch){
 if(!verified.has(cfg)||cfg.ref!==LABS_STAGING_REF||cfg.origin!=="https://"+LABS_STAGING_REF+".supabase.co")fail("target");
 const checks=[];let requests=0;
 async function call(segment,token,method="GET",body){
  if(!["/auth/v1/user","/functions/v1/ctf-range-control",ENDPOINT,...TABLES.map(t=>"/rest/v1/"+t+"?select=*&limit=1")].includes(segment))fail("path");
  if(method==="POST"&&!(segment===ENDPOINT&&exact(body,{action:"read",sessionId:body?.sessionId})&&UUID.test(body.sessionId)||
     segment==="/functions/v1/ctf-range-control"&&exact(body,{action:"sessions"})))fail("operation");
  if(!["GET","POST"].includes(method))fail("method");
  const headers={apikey:cfg.publicKey,Accept:"application/json"};
  if(token!==null)headers.Authorization="Bearer "+token;
  if(body!==undefined)headers["Content-Type"]="application/json";
  let response;
  requests++;
  try{response=await fetcher(cfg.origin+segment,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(10000)});}catch{fail("transport");}
  return {status:response.status,headers:response.headers,data:await read(response)};
 }
 const mark=id=>checks.push({id,passed:true});
 function noStore(res){if(!/\bno-store\b/i.test(res.headers.get("cache-control")??""))fail("cache_control");}
 function dormant(res){
  if(res.status!==503||!exact(res.data,{error:"Assessment unavailable"}))fail("dormant_response");
  noStore(res);
  if(res.headers.get("x-content-type-options")!=="nosniff"||res.headers.get("referrer-policy")!=="no-referrer")fail("security_headers");
 }
 const accounts=[];
 for(const [key,token] of [["a",cfg.tokenA],["b",cfg.tokenB]]){
  const auth=await call("/auth/v1/user",token);
  if(auth.status!==200||!UUID.test(auth.data?.id??"")||auth.data.is_anonymous!==false)fail("auth");
  const sessions=await call("/functions/v1/ctf-range-control",token,"POST",{action:"sessions"});
  if(sessions.status!==200)fail("session_inventory");noStore(sessions);
  let rows;try{rows=parseRangeSessionsResponse(sessions.data);}catch{fail("session_inventory");}
  if(rows.some(x=>["queued","provisioning","running","stopping"].includes(x.status)))fail("active_session");
  const own=rows.find(x=>x.status==="stopped");
  if(!own||own.id===MISSING)fail("owned_fixture_missing");
  accounts.push({key,token,id:auth.data.id,session:own.id,rows});
  mark("authenticated_owned_stopped_session_"+key);
 }
 const [a,b]=accounts;
 if(a.id===b.id||a.rows.some(x=>x.id===b.session)||b.rows.some(x=>x.id===a.session))fail("owner_isolation");
 mark("distinct_owners_and_sessions");
 for(const [account,other] of [[a,b],[b,a]]){
  const method=await call(ENDPOINT,account.token);
  if(method.status!==405||!exact(method.data,{error:"Method not allowed"}))fail("method_denial");
  noStore(method);mark("method_denied_"+account.key);
  for(const [label,id] of [["own",account.session],["foreign",other.session],["missing",MISSING]]){
   dormant(await call(ENDPOINT,account.token,"POST",{action:"read",sessionId:id}));
   mark("dormant_"+label+"_"+account.key);
  }
  for(const table of TABLES){
   const denied=await call("/rest/v1/"+table+"?select=*&limit=1",account.token);
   if(denied.status!==403||denied.data?.code!=="42501")fail("private_table_permission");
   mark("private_"+table+"_"+account.key);
  }
 }
 for(const [label,token] of [["missing",null],["invalid","invalid.jwt.token"]]){
  const denied=await call(ENDPOINT,token,"POST",{action:"read",sessionId:MISSING});
  if(![401,403].includes(denied.status))fail("gateway_auth_denial_"+label+"_http_"+(Number.isInteger(denied.status)?denied.status:"unknown"));
  mark("gateway_"+label+"_jwt_denied");
 }
 return {schema:"eternyx.labs.dormant-assessment-http.v1",projectRef:cfg.ref,observedAt:new Date().toISOString(),
  checks,requests,authenticatedOwnerCount:2,dormantReadDenials:6,privateTableDenials:6,
  populatedGradeIsolationVerified:false,hostedLearnerAcceptanceVerified:false,providerActivationAllowed:false,
  submissionsAttempted:0,grantsIssued:0,productionReleaseReady:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  if(process.argv.length!==3||!["--check-config","--run"].includes(process.argv[2]))fail("arguments");
  const cfg=configFromEnv(process.env);
  console.log(JSON.stringify(process.argv[2]==="--run"?await run(cfg):
   {schema:"eternyx.labs.dormant-assessment-config.v1",stagingOnly:true,networkRequests:0},null,2));
 }catch(e){console.error(/^labs_assessment_staging_[a-z_]+(?:_http_[0-9]{3})?$/.test(e?.message??"")?e.message:"labs_assessment_staging_failed");process.exitCode=1;}
}
