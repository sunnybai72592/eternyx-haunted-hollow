// Only the existing Supabase Data API receives the user session token.
// The registry cannot store credentials or reach an external cloud provider.
export const CLOUD_PROVIDERS=Object.freeze(["aws","azure","gcp","cloudflare","oracle","kubernetes"]);
export const CLOUD_ENVIRONMENTS=Object.freeze(["development","staging"]);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const valid=(provider,environment)=>CLOUD_PROVIDERS.includes(provider)&&CLOUD_ENVIRONMENTS.includes(environment);
export function parseCloudIntents(value,owner){
 if(!UUID.test(owner||"")||!Array.isArray(value)||value.length>12)throw Error("Invalid registry response");
 const keys=new Set();
 return value.map(row=>{
  if(!row||typeof row!=="object"||Array.isArray(row)||
     Object.keys(row).sort().join(",")!=="created_at,environment,owner_id,provider"||
     row.owner_id!==owner||!valid(row.provider,row.environment)||
     typeof row.created_at!=="string"||!Number.isFinite(Date.parse(row.created_at)))
   throw Error("Invalid registry record");
  const key=row.provider+"/"+row.environment;
  if(keys.has(key))throw Error("Duplicate registry record");
  keys.add(key);
  return {provider:row.provider,environment:row.environment,createdAt:row.created_at};
 });
}
export async function requestCloudIntents({url,key,token,owner,action="list",provider,environment,signal,fetcher=globalThis.fetch}){
 if(!UUID.test(owner||"")||typeof token!=="string"||!token||typeof key!=="string"||
    !key.startsWith("sb_publishable_"))throw Error("Invalid registry configuration");
 const base=new URL(url);
 if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash||base.port||base.pathname!=="/")
  throw Error("Invalid registry origin");
 if(!["list","add","remove"].includes(action)||action!=="list"&&!valid(provider,environment))throw Error("Invalid registry action");
 const target=new URL("/rest/v1/cloud_provider_connection_intents",base);
 target.searchParams.set("select","owner_id,provider,environment,created_at");
 if(action!=="add")target.searchParams.set("owner_id","eq."+owner);
 if(action==="list"){target.searchParams.set("order","created_at.desc");target.searchParams.set("limit","13");}
 if(action==="remove"){target.searchParams.set("provider","eq."+provider);target.searchParams.set("environment","eq."+environment);}
 const response=await fetcher(target.href,{method:action==="list"?"GET":action==="add"?"POST":"DELETE",
  headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json",Prefer:"return=representation"},
  ...(action==="add"?{body:JSON.stringify({provider,environment})}:{}),
  signal,cache:"no-store",redirect:"error",credentials:"omit"});
 if(!response.ok)throw Error("Registry request unavailable");
 const rows=parseCloudIntents(await response.json(),owner);
 if(action!=="list"&&(rows.length!==1||rows[0].provider!==provider||rows[0].environment!==environment))
  throw Error("Registry mutation was not confirmed");
 return rows;
}
