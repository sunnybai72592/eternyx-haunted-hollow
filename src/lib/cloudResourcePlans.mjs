import {CLOUD_PROVIDERS,CLOUD_ENVIRONMENTS} from "./cloudProviderIntents.mjs";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const PLAN_LIMITS=Object.freeze({slots:4,cpu:8,memory:8192,storage:40,duration:240});
const inRange=(x,min,max,step=1)=>Number.isInteger(x)&&x>=min&&x<=max&&x%step===0;
export function validPlan(p){
 return !!p&&inRange(p.slot,1,4)&&CLOUD_PROVIDERS.includes(p.provider)&&
 CLOUD_ENVIRONMENTS.includes(p.environment)&&
 ((p.workload==="namespace"&&p.provider==="kubernetes")||
 (p.workload==="container"&&!["cloudflare","kubernetes"].includes(p.provider)))&&
 inRange(p.cpu_cores,1,2)&&inRange(p.memory_mib,256,2048,256)&&
 inRange(p.storage_gib,1,10)&&inRange(p.duration_minutes,15,60,15);
}
const fields=["slot","provider","environment","workload","cpu_cores","memory_mib","storage_gib","duration_minutes"];
const select=["owner_id",...fields,"created_at"].join(",");
export function parseResourcePlans(rows,owner){
 if(!UUID.test(owner||"")||!Array.isArray(rows)||rows.length>4)throw Error("Invalid resource plans");
 const slots=new Set();
 return rows.map(p=>{
  if(!validPlan(p)||p.owner_id!==owner||slots.has(p.slot)||
     Object.keys(p).sort().join(",")!==select.split(",").sort().join(",")||
     typeof p.created_at!=="string"||!Number.isFinite(Date.parse(p.created_at)))throw Error("Invalid resource plan");
  slots.add(p.slot);return Object.fromEntries(fields.map(k=>[k,p[k]]));
 });
}
export function summarizeResourcePlans(rows){
 return rows.reduce((s,p)=>({slots:s.slots+1,cpu:s.cpu+p.cpu_cores,memory:s.memory+p.memory_mib,storage:s.storage+p.storage_gib,duration:s.duration+p.duration_minutes}),{slots:0,cpu:0,memory:0,storage:0,duration:0});
}
export async function requestResourcePlans({url,key,token,owner,action="list",plan,slot,signal,fetcher=globalThis.fetch}){
 if(!UUID.test(owner||"")||typeof token!=="string"||!token||typeof key!=="string"||!key.startsWith("sb_publishable_"))throw Error("Invalid config");
 const base=new URL(url);
 if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash||base.port||base.pathname!=="/")throw Error("Invalid origin");
 if(!["list","add","remove"].includes(action)||action==="add"&&!validPlan(plan)||action==="remove"&&!inRange(slot,1,4))throw Error("Invalid action");
 const target=new URL("/rest/v1/cloud_resource_plans",base);
 target.searchParams.set("select",select);
 if(action!=="add")target.searchParams.set("owner_id","eq."+owner);
 if(action==="list"){target.searchParams.set("order","slot.asc");target.searchParams.set("limit","5");}
 if(action==="remove")target.searchParams.set("slot","eq."+slot);
 const payload=action==="add"?Object.fromEntries(fields.map(k=>[k,plan[k]])):null;
 const response=await fetcher(target.href,{method:action==="list"?"GET":action==="add"?"POST":"DELETE",
 headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json",Prefer:"return=representation"},
 ...(payload?{body:JSON.stringify(payload)}:{}),signal,cache:"no-store",redirect:"error",credentials:"omit"});
 if(!response.ok)throw Error("Resource plan request unavailable");
 const rows=parseResourcePlans(await response.json(),owner);
 if(action==="add"&&(rows.length!==1||fields.some(k=>rows[0][k]!==payload[k]))||
 action==="remove"&&(rows.length!==1||rows[0].slot!==slot))throw Error("Mutation not confirmed");
 return rows;
}
