// No provider calls, credentials, workers or actual reservations.
// Dependencies are supplied by the fixed Edge adapter, never request JSON.
export const STAGING_URL="https://mhodwvypfbxafamkrgsk.supabase.co";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const id=x=>typeof x==="string"&&UUID.test(x);
const slot=x=>Number.isInteger(x)&&x>=1&&x<=4;
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).sort().join(",")===keys.slice().sort().join(",");
const time=x=>typeof x==="string"&&Number.isFinite(Date.parse(x));
const flags={execution_authorized:false,actual_capacity_reserved:false};
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,x-client-info,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const reply=(body,status=200)=>new Response(JSON.stringify({...body,...flags}),{status,headers});
const reject=(code,status)=>reply({ok:false,code},status);
export function parseCapacityAction(x){
 if(exact(x,["action"])&&x.action==="list")return {action:"list"};
 if(exact(x,["action","slot","planInstanceId","requestId"])&&x.action==="hold"&&slot(x.slot)&&id(x.planInstanceId)&&id(x.requestId))return x;
 if(exact(x,["action","planInstanceId","requestId"])&&x.action==="release"&&id(x.planInstanceId)&&id(x.requestId))return x;
 return null;
}
// A fixed UTC window prevents an old environment snapshot from enabling
// new requests indefinitely. Missing/malformed values fail closed.
const utc=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
export function capacityMutationEnabled({url,gate,owners,window,emergencyStop},owner,now=Date.now()){
 const list=typeof owners==="string"?owners.split(","):[];
 const parts=typeof window==="string"?window.split("/"):[];
 if(parts.length!==2||!parts.every(utc)||!Number.isFinite(now))return false;
 const [start,end]=parts.map(Date.parse);
 return url===STAGING_URL&&gate==="I_APPROVE_STAGING_CAPACITY_REHEARSAL"&&emergencyStop==="false"&&end>start&&end-start<=15*60*1000&&now>=start&&now<end&&list.length===2&&list.every(id)&&new Set(list).size===2&&list.includes(owner);
}
async function readBounded(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")||""))throw Error("content");
 const length=req.headers.get("content-length");
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>1024))throw Error("size");
 if(!req.body)throw Error("body");
 const reader=req.body.getReader();
 let chunks=[],n=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;
   n+=value.byteLength;if(n>1024){void reader.cancel().catch(()=>{});throw Error("size");}chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(n);let offset=0;
 for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}
function listRecords(data,owner,now){
 if(!object(data)||!Array.isArray(data.plans)||data.plans.length>4||!Array.isArray(data.holds)||data.holds.length>4)throw Error("unavailable");
 const slots=new Set(),instances=new Set(),requests=new Set();
 const plans=data.plans.map(p=>{
  if(!exact(p,["owner_id","slot","plan_instance_id"])||p.owner_id!==owner||!slot(p.slot)||!id(p.plan_instance_id)||slots.has(p.slot)||instances.has(p.plan_instance_id))throw Error("unavailable");
  slots.add(p.slot);instances.add(p.plan_instance_id);return {slot:p.slot,planInstanceId:p.plan_instance_id};
 });
 const heldSlots=new Set();
 const holds=data.holds.map(h=>{
  if(!exact(h,["owner_id","slot","plan_instance_id","request_id","held_at","expires_at","released_at"])||h.owner_id!==owner||!id(h.request_id)||requests.has(h.request_id)||heldSlots.has(h.slot)||!plans.some(p=>p.slot===h.slot&&p.planInstanceId===h.plan_instance_id)||!time(h.held_at)||!time(h.expires_at)||Date.parse(h.expires_at)<=Date.parse(h.held_at)||Date.parse(h.expires_at)-Date.parse(h.held_at)>3600000||h.released_at!==null&&(!time(h.released_at)||Date.parse(h.released_at)<Date.parse(h.held_at)||Date.parse(h.released_at)>=Date.parse(h.expires_at)))throw Error("unavailable");
  requests.add(h.request_id);heldSlots.add(h.slot);
  return {slot:h.slot,planInstanceId:h.plan_instance_id,requestId:h.request_id,heldAt:h.held_at,expiresAt:h.expires_at,releasedAt:h.released_at,state:h.released_at!==null?"released":Date.parse(h.expires_at)<=now?"expired":"held"};
 });
 return {plans,holds};
}
const reasons=new Map([["invalid_request",400],["not_found",404],["idempotency_conflict",409],["plan_already_consumed",409],["rehearsal_quota",429],["unsupported_isolation",503],["plan_retired",409],["recovery_history_limit",429]]);
export async function handleCapacityRequest(req,deps){
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reject("method_not_allowed",405);
 if(deps.url!==STAGING_URL)return reject("service_dormant",503);
 let parsed;
 try{parsed=parseCapacityAction(await readBounded(req));}catch(e){return reject(e?.message==="size"?"request_too_large":"invalid_request",e?.message==="size"?413:400);}
 if(!parsed)return reject("invalid_request",400);
 try{
  const auth=await deps.authenticate(req);
  const owner=auth?.user?.id;
  if(!id(owner)||auth.user.is_anonymous!==false||!auth.client)return reject("authentication_required",401);
  const enabled=capacityMutationEnabled(deps,owner);
  if(parsed.action==="list"){
   const now=Date.now();
   const snapshot=listRecords(await deps.list(auth.client,owner),owner,now);
   return reply({ok:true,source:"authenticated_staging_rehearsal",observedAt:new Date(now).toISOString(),mutationEnabled:enabled,...snapshot});
  }
  if(!capacityMutationEnabled(deps,owner))return reject("rehearsal_disabled",403);
  const data=await deps.mutate(auth.client,owner,parsed);
  if(!object(data))throw Error("unavailable");
  if(data.ok===false&&reasons.has(data.reason))return reject(data.reason,reasons.get(data.reason));
  if(data.ok!==true||data.execution_authorized!==false||data.actual_capacity_reserved!==false||typeof data.reused!=="boolean"||!["held","released","expired"].includes(data.state))throw Error("unavailable");
  if(parsed.action==="hold"&&(data.request_id!==parsed.requestId||!time(data.expires_at)))throw Error("unavailable");
  if(parsed.action==="release"&&data.state==="held")throw Error("unavailable");
  return reply({ok:true,requestId:parsed.requestId,planInstanceId:parsed.planInstanceId,state:data.state,reused:data.reused,...(parsed.action==="hold"?{expiresAt:data.expires_at}:{})});
 }catch{return reject("service_unavailable",503);}
}
