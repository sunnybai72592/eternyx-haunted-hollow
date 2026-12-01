const BASE="https://mhodwvypfbxafamkrgsk.supabase.co";
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const slot=x=>Number.isInteger(x)&&x>=1&&x<=4;
const date=x=>typeof x==="string"&&Number.isFinite(Date.parse(x));
const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,k)=>obj(x)&&Object.keys(x).sort().join(",")===k.slice().sort().join(",");
export const CAPACITY_SNAPSHOT_TTL=60000;
export const isCapacityStaging=url=>url===BASE;
export function parseCapacitySnapshot(x,rows,owner,now=Date.now()){
 if(!uuid(owner)||!obj(x)||x.ok!==true||x.source!=="authenticated_staging_rehearsal"||x.execution_authorized!==false||x.actual_capacity_reserved!==false||typeof x.mutationEnabled!=="boolean"||!date(x.observedAt)||Math.abs(now-Date.parse(x.observedAt))>CAPACITY_SNAPSHOT_TTL||!Array.isArray(x.plans)||x.plans.length>4||!Array.isArray(x.holds)||x.holds.length>4||!Array.isArray(rows)||rows.length>64)throw Error("Invalid capacity snapshot");
 const plans=new Map(),instances=new Set(),holds=new Map(),requests=new Set();
 for(const p of x.plans){
  if(!exact(p,["slot","planInstanceId"])||!slot(p.slot)||!uuid(p.planInstanceId)||plans.has(p.slot)||instances.has(p.planInstanceId))throw Error("Invalid plan");
  plans.set(p.slot,p.planInstanceId);instances.add(p.planInstanceId);
 }
 for(const h of x.holds){
  if(!exact(h,["slot","planInstanceId","requestId","heldAt","expiresAt","releasedAt","state"])||plans.get(h.slot)!==h.planInstanceId||!uuid(h.requestId)||requests.has(h.requestId)||holds.has(h.slot)||!date(h.heldAt)||!date(h.expiresAt)||Date.parse(h.expiresAt)<=Date.parse(h.heldAt)||Date.parse(h.expiresAt)-Date.parse(h.heldAt)>3600000||h.releasedAt!==null&&(!date(h.releasedAt)||Date.parse(h.releasedAt)<Date.parse(h.heldAt)||Date.parse(h.releasedAt)>=Date.parse(h.expiresAt)))throw Error("Invalid hold");
  const state=h.releasedAt!==null?"released":Date.parse(h.expiresAt)<=Date.parse(x.observedAt)?"expired":"held";
  if(state!==h.state)throw Error("Inconsistent hold state");
  holds.set(h.slot,h);requests.add(h.requestId);
 }
 const seen=new Set(),seenInstances=new Set();
 const recovery=rows.map(j=>{
  if(!exact(j,["owner_id","request_id","slot","plan_instance_id","held_at","expires_at","released_at","fence","lease_until","result"])||j.owner_id!==owner||!uuid(j.request_id)||!uuid(j.plan_instance_id)||!slot(j.slot)||seen.has(j.request_id)||seenInstances.has(j.plan_instance_id)||!date(j.held_at)||!date(j.expires_at)||Date.parse(j.expires_at)<=Date.parse(j.held_at)||Date.parse(j.expires_at)-Date.parse(j.held_at)>3600000||j.released_at!==null&&(!date(j.released_at)||Date.parse(j.released_at)<Date.parse(j.held_at)||Date.parse(j.released_at)>=Date.parse(j.expires_at))||!Number.isInteger(j.fence)||j.fence<0||j.fence>3||j.lease_until!==null&&(!date(j.lease_until)||j.fence===0||Date.parse(j.lease_until)>Date.parse(j.expires_at))||![null,"verified","needs_review"].includes(j.result)||j.result!==null&&(j.fence===0||j.lease_until!==null))throw Error("Invalid recovery receipt");
  seen.add(j.request_id);seenInstances.add(j.plan_instance_id);
  const h=holds.get(j.slot);
  const current=h?.requestId===j.request_id;
  if(current&&(h.planInstanceId!==j.plan_instance_id||Date.parse(h.heldAt)!==Date.parse(j.held_at)||Date.parse(h.expiresAt)!==Date.parse(j.expires_at)||(h.releasedAt===null?null:Date.parse(h.releasedAt))!==(j.released_at===null?null:Date.parse(j.released_at))))throw Error("Inconsistent recovery snapshot");
  if(!current&&plans.get(j.slot)===j.plan_instance_id)throw Error("Incomplete active receipt");
  return {requestId:j.request_id,slot:j.slot,state:current?h.state:"retired",released:j.released_at!==null,expiresAt:j.expires_at,fence:j.fence,result:j.result};
 });
 if([...requests].some(id=>!seen.has(id)))throw Error("Missing recovery receipt");
 return {observedAt:x.observedAt,mutationEnabled:x.mutationEnabled,plans:plans.size,holds:[...holds.values()].map(h=>({slot:h.slot,state:h.state,expiresAt:h.expiresAt})),recovery};
}
export async function loadCapacityReadModel({url,key,token,owner,signal,fetcher=globalThis.fetch}){
 if(!isCapacityStaging(url)||typeof key!=="string"||!key.startsWith("sb_publishable_")||typeof token!=="string"||!token||!uuid(owner))throw Error("Invalid staging configuration");
 const headers={apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"};
 const options={headers,signal,cache:"no-store",redirect:"error",credentials:"omit"};
 const rest=new URL("/rest/v1/cloud_capacity_recovery",BASE);
 rest.searchParams.set("select","owner_id,request_id,slot,plan_instance_id,held_at,expires_at,released_at,fence,lease_until,result");
 rest.searchParams.set("owner_id","eq."+owner);rest.searchParams.set("order","held_at.desc,request_id.asc");rest.searchParams.set("limit","65");
 const [service,journal]=await Promise.all([fetcher(BASE+"/functions/v1/cloud-capacity-rehearsal",{...options,method:"POST",body:JSON.stringify({action:"list"})}),fetcher(rest.href,{...options,method:"GET"})]);
 if(!service.ok||!journal.ok||!service.headers.get("cache-control")?.includes("no-store"))throw Error("Capacity unavailable");
 return parseCapacitySnapshot(await service.json(),await journal.json(),owner);
}
