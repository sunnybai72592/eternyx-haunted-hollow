/** Runtime-neutral dormant learner assessment HTTP boundary. No host control. */
import {rangeActivationPermitted,readBoundedRangeJson,BoundedRangeBodyError} from "./ctf-range-dormant-rollout.mjs";
import {hashAccessToken,validAccessToken} from "./ctf-range-access-contract.mjs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const OPTIONS=Object.freeze({"authorization-denial":[200,403,404,405],"unknown-resource":[200,403,404,405],
  "method-restriction":[200,403,404,405],"allowed-method":["GET","POST","PUT"],
  "cache-policy":["no-store","public","max-age=60"],"content-sniffing":["nosniff","sniff","none"]});
const exact=(o,keys)=>!!o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const id=v=>typeof v==="string"&&UUID.test(v);
const headers=Object.freeze({"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8",
  "Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"});
const reply=(body,status)=>new Response(JSON.stringify(body),{status,headers});
const unavailable=()=>reply({error:"Assessment unavailable"},503);
const denied=()=>reply({error:"Assessment unavailable for this session"},403);

export function parseAssessmentRequest(input){
  if(!id(input?.sessionId))return null;
  if(exact(input,["action","sessionId"])&&input.action==="read")return {action:"read",sessionId:input.sessionId};
  if(!exact(input,["action","sessionId","accessToken","answers"])||input.action!=="submit"||
    !validAccessToken(input.accessToken)||!exact(input.answers,Object.keys(OPTIONS))||
    !Object.keys(OPTIONS).every(k=>OPTIONS[k].includes(input.answers[k])))return null;
  return {action:"submit",sessionId:input.sessionId,accessToken:input.accessToken,
    answers:Object.fromEntries(Object.keys(OPTIONS).map(k=>[k,input.answers[k]]))};
}

export function safeAssessmentResult(data,sessionId){
  if(!exact(data,["ok","sessionId","correct","total","submittedAt"])||
    data.ok!==true||data.sessionId!==sessionId||!Number.isInteger(data.correct)||data.correct<0||
    data.correct>6||data.total!==6||typeof data.submittedAt!=="string"||
    !Number.isFinite(Date.parse(data.submittedAt)))return null;
  return {sessionId,correct:data.correct,total:6,submittedAt:data.submittedAt};
}

// This isolated core is callable from tests, never directly exposed as an Edge route.
// The caller must authenticate with a trusted getUser() implementation.
export async function authorizedAssessmentCore(req,authenticate){
  let parsed;
  try{parsed=parseAssessmentRequest(await readBoundedRangeJson(req,512));}
  catch(e){return reply({error:"Invalid assessment request"},e instanceof BoundedRangeBodyError?e.status:400);}
  if(!parsed)return reply({error:"Invalid assessment request"},400);
  try{
    const {user,supabase}=await authenticate(req);
    if(!user||user.is_anonymous!==false||!id(user.id)||typeof supabase?.rpc!=="function")
      return reply({error:"Sign in to access your assessment"},401);
    const params={p_user:user.id,p_session:parsed.sessionId};
    let fn="ctf_http_read_assessment";
    if(parsed.action==="submit"){
      fn="ctf_http_submit_assessment";
      params.p_grant_hash=await hashAccessToken(parsed.accessToken);
      params.p_answers=parsed.answers;
    }
    const result=await supabase.rpc(fn,params);
    if(result?.error)return unavailable();
    const data=result?.data;
    if(data?.ok===false){
      // Do not disclose whether a foreign session or result exists.
      if(exact(data,["ok","reason"])&&data.reason==="unavailable")return denied();
      if(parsed.action==="submit"&&exact(data,["ok","reason"])&&data.reason==="already_submitted")
        return reply({error:"Assessment already submitted"},409);
      return unavailable();
    }
    const grade=safeAssessmentResult(data,parsed.sessionId);
    return grade?reply(grade,200):unavailable();
  }catch{return unavailable();}
}

export function assessmentHandler(authenticate,env){
  return async req=>{
    if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
    // The platform gateway is defense in depth, not our identity boundary.
    // Require an ordinary, verified user even while the feature is dormant.
    const unauthorized=()=>reply({error:"Sign in to access your assessment"},401);
    const bearer=req.headers.get("authorization")??"";
    if(bearer.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(bearer))return unauthorized();
    let verified;
    try{verified=await authenticate(req);}catch{return unauthorized();}
    const {user,supabase}=verified??{};
    if(!user||user.is_anonymous!==false||!id(user.id)||typeof supabase?.rpc!=="function")return unauthorized();
    if(req.method!=="POST")return reply({error:"Method not allowed"},405);
    // Hard source lock. Environment flags alone cannot enable this release.
    // Auth verification above must never issue an assessment RPC.
    if(!rangeActivationPermitted()||env("CTF_RANGE_ASSESSMENT_ENABLED")!=="true"||
      env("CTF_RANGE_INGRESS_REVIEWED")!=="true")return unavailable();
    return authorizedAssessmentCore(req,async()=>verified);
  };
}
