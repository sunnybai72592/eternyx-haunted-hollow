import {useEffect,useRef,useState} from "react";
import {supabase} from "@/integrations/supabase/client";
import {useAuthStore} from "@/store/authStore";
import CloudResourcePlanning from "./CloudResourcePlanning";
import {CLOUD_PROVIDERS,CLOUD_ENVIRONMENTS,requestCloudIntents} from "@/lib/cloudProviderIntents.mjs";

const labels:Record<string,string>={aws:"Amazon Web Services",azure:"Microsoft Azure",gcp:"Google Cloud",cloudflare:"Cloudflare",oracle:"Oracle Cloud",kubernetes:"Kubernetes"};
type Intent={provider:string;environment:string;createdAt:string};

function OwnerRegistry({owner}:{owner:string}){
 const [rows,setRows]=useState<Intent[]|null>(null);
 const [provider,setProvider]=useState("aws");
 const [environment,setEnvironment]=useState("staging");
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const active=useRef<AbortController|null>(null);
 const operate=async(action:"list"|"add"|"remove",p=provider,e=environment)=>{
  if(active.current)return;
  const controller=new AbortController();
  active.current=controller;setBusy(true);setNotice("");setRows(null);
  const timeout=window.setTimeout(()=>controller.abort(),15000);
  try{
   const session=await supabase.auth.getSession();
   const token=session.data.session?.access_token;
   if(session.error||!token||session.data.session?.user.id!==owner)throw Error("Identity unavailable");
   const identity=await supabase.auth.getUser(token);
   const current=()=>!controller.signal.aborted&&useAuthStore.getState().isAuthenticated&&useAuthStore.getState().user?.id===owner;
   if(identity.error||identity.data.user?.id!==owner||identity.data.user.is_anonymous||!current())throw Error("Identity unavailable");
   const config={url:import.meta.env.VITE_SUPABASE_URL,key:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,token,owner,signal:controller.signal};
   if(action!=="list")await requestCloudIntents({...config,action,provider:p,environment:e});
   const result=await requestCloudIntents({...config,action:"list"});
   const after=await supabase.auth.getSession();
   if(!current()||after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==token)throw Error("Session changed");
   setRows(result);
   if(action!=="list")setNotice(action==="add"?"Planning intent saved. No provider connected.":"Planning intent and its dependent planning records removed. No provider contacted.");
  }catch{
   if(active.current===controller){setRows(null);setNotice("Registry unavailable or action not confirmed. Refresh before retrying. No provider connection is implied.");}
  }finally{
   window.clearTimeout(timeout);
   if(active.current===controller){active.current=null;setBusy(false);}
  }
 };
 useEffect(()=>{
  void operate("list");
  return ()=>{active.current?.abort();active.current=null;};
 },[owner]);
 const duplicate=rows?.some(x=>x.provider===provider&&x.environment===environment);
 return <div className="mt-4 space-y-4">
  <button type="button" onClick={()=>void operate("list")} disabled={busy} className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium disabled:opacity-50">Refresh provider registry</button>
  {notice&&<p role="status" className="break-words text-sm text-muted-foreground">{notice}</p>}
  {busy?<p role="status" className="text-sm">Checking your account registry…</p>:rows===null?<p className="text-sm text-muted-foreground">Registry data is not available. No saved connection is assumed.</p>:<>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="space-y-2 text-sm font-medium">Provider<select value={provider} onChange={e=>setProvider(e.target.value)} className="block min-h-11 w-full rounded-lg border border-border bg-background px-3">{CLOUD_PROVIDERS.map(p=><option key={p} value={p}>{labels[p]}</option>)}</select></label>
    <label className="space-y-2 text-sm font-medium">Environment<select value={environment} onChange={e=>setEnvironment(e.target.value)} className="block min-h-11 w-full rounded-lg border border-border bg-background px-3">{CLOUD_ENVIRONMENTS.map(e=><option key={e} value={e}>{e}</option>)}</select></label>
   </div>
   <button type="button" disabled={duplicate||rows.length>=12} onClick={()=>void operate("add")} className="min-h-11 rounded-lg bg-cyan-500 px-4 text-sm font-semibold text-slate-950 disabled:opacity-50">Save planning intent</button>
   {duplicate&&<p className="text-xs text-muted-foreground">This provider and environment are already registered.</p>}
   <p className="text-xs text-muted-foreground">{rows.length}/12 planning records · not a compute quota.</p>
   {rows.length===0?<p className="text-sm text-muted-foreground">No planning intents saved.</p>:<ul className="grid gap-3 sm:grid-cols-2">{rows.map(row=><li key={row.provider+"/"+row.environment} className="rounded-lg border border-border p-4"><p className="font-medium">{labels[row.provider]}</p><p className="mt-1 text-xs text-muted-foreground">{row.environment} · Planned only · Credentials not linked</p><button type="button" className="mt-3 min-h-11 rounded border border-border px-3 text-sm" onClick={()=>void operate("remove",row.provider,row.environment)}>Remove intent and dependent plans</button></li>)}</ul>}
   <CloudResourcePlanning key={owner} owner={owner} intents={rows}/>
  </>}
 </div>;
}

export default function CloudProviderRegistry(){
 const owner=useAuthStore(s=>s.isAuthenticated?s.user?.id:null);
 return <section aria-labelledby="provider-registry-title" className="rounded-2xl border border-border bg-card p-5 sm:p-7">
  <h2 id="provider-registry-title" className="text-xl font-semibold">Cloud provider connection registry</h2>
  <p className="mt-2 text-sm leading-6 text-muted-foreground">Save private, account-owned plans for development and staging. These are not active connections. There is no credential entry, cloud API access, resource provisioning or billing.</p>
  <p className="mt-3 rounded-lg border border-amber-500/30 p-3 text-xs leading-5">Activation requires separate provider authorization, server-side credential storage and rotation, verified least-privilege access, cost controls, and independently approved execution infrastructure.</p>
  {owner?<OwnerRegistry key={owner} owner={owner}/>:<p className="mt-4 text-sm text-muted-foreground">Sign in to manage your planning registry.</p>}
 </section>;
}
