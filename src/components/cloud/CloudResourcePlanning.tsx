import {useEffect,useRef,useState} from "react";
import {supabase} from "@/integrations/supabase/client";
import {useAuthStore} from "@/store/authStore";
import {PLAN_LIMITS,requestResourcePlans,summarizeResourcePlans} from "@/lib/cloudResourcePlans.mjs";

type Intent={provider:string;environment:string};
type Plan={slot:number;provider:string;environment:string;workload:string;cpu_cores:number;memory_mib:number;storage_gib:number;duration_minutes:number};
const intentKey=(i:Intent)=>i.provider+"/"+i.environment;
export default function CloudResourcePlanning({owner,intents}:{owner:string;intents:Intent[]}){
 const available=intents.filter(i=>i.provider!=="cloudflare");
 const [selected,setSelected]=useState("");
 const [cpu,setCpu]=useState(1);
 const [memory,setMemory]=useState(512);
 const [storage,setStorage]=useState(2);
 const [duration,setDuration]=useState(30);
 const [rows,setRows]=useState<Plan[]|null>(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const active=useRef<AbortController|null>(null);
 const chosen=available.find(i=>intentKey(i)===selected)??available[0];
 const operate=async(action:"list"|"add"|"remove",plan?:Plan,slot?:number)=>{
  if(active.current)return;
  const controller=new AbortController();
  active.current=controller;setBusy(true);setRows(null);setNotice("");
  const timeout=window.setTimeout(()=>controller.abort(),15000);
  const current=()=>active.current===controller&&!controller.signal.aborted&&useAuthStore.getState().isAuthenticated&&useAuthStore.getState().user?.id===owner;
  try{
   const session=await supabase.auth.getSession();
   const token=session.data.session?.access_token;
   if(session.error||!token||session.data.session?.user.id!==owner)throw Error("Identity unavailable");
   const identity=await supabase.auth.getUser(token);
   if(identity.error||identity.data.user?.id!==owner||identity.data.user.is_anonymous||!current())throw Error("Identity unavailable");
   const config={url:import.meta.env.VITE_SUPABASE_URL,key:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,owner,token,signal:controller.signal};
   if(action!=="list")await requestResourcePlans({...config,action,plan,slot});
   const result=await requestResourcePlans({...config,action:"list"});
   const after=await supabase.auth.getSession();
   if(!current()||after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==token)throw Error("Session changed");
   setRows(result as Plan[]);
   if(action!=="list")setNotice(action==="add"?"Resource plan saved. No capacity reserved.":"Resource plan removed. No resources were terminated.");
  }catch{
   if(active.current===controller){setRows(null);setNotice("Resource plans unavailable or action not confirmed. Refresh before retrying.");}
  }finally{
   window.clearTimeout(timeout);
   if(active.current===controller){active.current=null;setBusy(false);}
  }
 };
 useEffect(()=>{void operate("list");return()=>{active.current?.abort();active.current=null;};},[owner]);
 const slot=rows&&[1,2,3,4].find(n=>!rows.some(p=>p.slot===n));
 const totals=rows?summarizeResourcePlans(rows):null;
 return <section aria-labelledby="resource-planning-title" className="mt-6 space-y-4 border-t border-border pt-5">
  <h3 id="resource-planning-title" className="text-lg font-semibold">Resource planning &amp; limits</h3>
  <p className="text-sm leading-6 text-muted-foreground">Four planning slots per account. Limits constrain saved specifications, not live capacity, subscription entitlement, or billing. No compute is reserved or provisioned.</p>
  <button type="button" disabled={busy} onClick={()=>void operate("list")} className="min-h-11 rounded-lg border border-border px-4 text-sm disabled:opacity-50">Refresh resource plans</button>
  {notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  {busy?<p role="status" className="text-sm">Loading resource plans…</p>:!rows||!totals?<p className="text-sm text-muted-foreground">Resource planning backend is unavailable. No capacity or saved plan is assumed.</p>:<>
   <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">{([["Slots",totals.slots,PLAN_LIMITS.slots],["CPU cores",totals.cpu,PLAN_LIMITS.cpu],["Memory (MiB)",totals.memory,PLAN_LIMITS.memory],["Storage (GiB)",totals.storage,PLAN_LIMITS.storage]] as const).map(([label,value,limit])=><div key={label} className="rounded-lg border border-border p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-semibold">{value} / {limit}</dd></div>)}</dl>
   {chosen&&slot?<div className="space-y-3">
    <label className="block text-sm">Provider intent<select value={intentKey(chosen)} onChange={e=>setSelected(e.target.value)} className="block min-h-11 w-full rounded-lg border border-border bg-background px-3">{available.map(i=><option key={intentKey(i)} value={intentKey(i)}>{i.provider} · {i.environment}</option>)}</select></label>
    <div className="grid grid-cols-2 gap-3">
     {([{label:"CPU cores",value:cpu,set:setCpu,options:[1,2]},{label:"Memory (MiB)",value:memory,set:setMemory,options:[256,512,768,1024,1280,1536,1792,2048]},{label:"Storage (GiB)",value:storage,set:setStorage,options:[1,2,3,4,5,6,7,8,9,10]},{label:"Duration (minutes)",value:duration,set:setDuration,options:[15,30,45,60]}]).map(f=><label key={f.label} className="block text-sm">{f.label}<select value={f.value} onChange={e=>f.set(Number(e.target.value))} className="block min-h-11 w-full rounded-lg border border-border bg-background px-3">{f.options.map(n=><option key={n} value={n}>{n}</option>)}</select></label>)}
    </div>
    <p className="text-xs text-muted-foreground">Workload: {chosen.provider==="kubernetes"?"namespace":"container"} · slot {slot}</p>
    <button type="button" onClick={()=>void operate("add",{slot,provider:chosen.provider,environment:chosen.environment,workload:chosen.provider==="kubernetes"?"namespace":"container",cpu_cores:cpu,memory_mib:memory,storage_gib:storage,duration_minutes:duration})} className="min-h-11 rounded-lg bg-cyan-500 px-4 text-sm font-semibold text-slate-950">Save resource plan</button>
   </div>:<p className="text-sm text-muted-foreground">{!chosen?"Save a compute-capable provider intent first. Cloudflare is not included in this compute planning model.":"All four planning slots are occupied."}</p>}
   <ul className="grid gap-3 sm:grid-cols-2">{rows.map(p=><li key={p.slot} className="rounded-lg border border-border p-3"><p className="font-medium">Slot {p.slot} · {p.provider} · {p.environment}</p><p className="text-xs text-muted-foreground">{p.workload} · {p.cpu_cores} CPU · {p.memory_mib} MiB · {p.storage_gib} GiB · {p.duration_minutes} min</p><p className="mt-2 text-xs">Planned only — not running</p><button type="button" onClick={()=>void operate("remove",undefined,p.slot)} className="mt-2 min-h-11 rounded border border-border px-3 text-sm">Remove plan {p.slot}</button></li>)}</ul>
  </>}
 </section>;
}
