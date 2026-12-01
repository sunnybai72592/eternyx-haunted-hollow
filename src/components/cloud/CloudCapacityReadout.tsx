import {useCallback,useEffect,useRef,useState} from "react";
import {supabase} from "@/integrations/supabase/client";
import {useAuthStore} from "@/store/authStore";
import {CAPACITY_SNAPSHOT_TTL,isCapacityStaging,loadCapacityReadModel} from "@/lib/cloudCapacityReadModel.mjs";

type Snapshot=Awaited<ReturnType<typeof loadCapacityReadModel>>;
function OwnerReadout({owner}:{owner:string}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const active=useRef<AbortController|null>(null);
 const expiry=useRef<number|undefined>(undefined);
 const invalidate=useCallback(()=>{
  active.current?.abort();active.current=null;
  window.clearTimeout(expiry.current);expiry.current=undefined;
  setSnapshot(null);setBusy(false);setNotice("");
 },[]);
 const load=useCallback(async()=>{
  if(active.current||!navigator.onLine||document.visibilityState!=="visible")return;
  const controller=new AbortController();
  active.current=controller;setSnapshot(null);setNotice("");setBusy(true);
  window.clearTimeout(expiry.current);
  const timeout=window.setTimeout(()=>controller.abort(),15000);
  const current=()=>active.current===controller&&!controller.signal.aborted&&navigator.onLine&&document.visibilityState==="visible"&&useAuthStore.getState().isAuthenticated&&useAuthStore.getState().user?.id===owner;
  try{
   const before=await supabase.auth.getSession();
   const token=before.data.session?.access_token;
   if(before.error||!token||before.data.session?.user.id!==owner||!current())throw Error("Session unavailable");
   const verified=await supabase.auth.getUser(token);
   if(verified.error||verified.data.user?.id!==owner||verified.data.user.is_anonymous!==false||!current())throw Error("Identity unavailable");
   const next=await loadCapacityReadModel({url:import.meta.env.VITE_SUPABASE_URL,key:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,token,owner,signal:controller.signal});
   const after=await supabase.auth.getSession();
   if(after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==token||!current())throw Error("Session changed");
   const remaining=CAPACITY_SNAPSHOT_TTL-Math.max(0,Date.now()-Date.parse(next.observedAt));
   if(remaining<=0)throw Error("Expired sample");
   setSnapshot(next);
   expiry.current=window.setTimeout(()=>{setSnapshot(null);setNotice("Snapshot expired. Refresh to load current records.");},remaining);
  }catch{
   if(active.current===controller){setSnapshot(null);setNotice("Capacity records unavailable or changed during refresh. No status is assumed.");}
  }finally{
   window.clearTimeout(timeout);
   if(active.current===controller){active.current=null;setBusy(false);}
  }
 },[owner]);
 useEffect(()=>{
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{
   if(event==="SIGNED_OUT"||event==="SIGNED_IN"||event==="TOKEN_REFRESHED"||event==="USER_UPDATED")invalidate();
  });
  const visibility=()=>{if(document.visibilityState!=="visible")invalidate();};
  document.addEventListener("visibilitychange",visibility);
  window.addEventListener("offline",invalidate);
  return ()=>{subscription.unsubscribe();document.removeEventListener("visibilitychange",visibility);window.removeEventListener("offline",invalidate);active.current?.abort();active.current=null;window.clearTimeout(expiry.current);};
 },[invalidate]);
 return <>
  <button type="button" disabled={busy} onClick={()=>void load()} className="mt-3 min-h-11 rounded-lg border border-cyan-500/40 px-4 text-sm font-semibold disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-cyan-500">{busy?"Loading…":"Refresh my capacity records"}</button>
  {notice&&<p role="status" className="mt-3 text-sm text-muted-foreground">{notice}</p>}
  {!snapshot?<p className="mt-3 text-sm text-muted-foreground">No current snapshot. Refresh while signed in and online.</p>:<>
   <p className="mt-3 text-sm text-muted-foreground">Observed at <time dateTime={snapshot.observedAt}>{new Date(snapshot.observedAt).toLocaleString()}</time>. Read-only snapshot, not live provider telemetry.</p>
   <p className="mt-2 text-sm font-medium">{snapshot.mutationEnabled?"Rehearsal gate was enabled for this account at observation":"Rehearsal gate was disabled for this account at observation"}. No dashboard action can activate it.</p>
   <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
    <div className="rounded-lg border border-border p-3"><dt className="text-xs text-muted-foreground">Saved plans</dt><dd className="text-xl font-semibold">{snapshot.plans}</dd></div>
    <div className="rounded-lg border border-border p-3"><dt className="text-xs text-muted-foreground">Held rehearsal metadata</dt><dd className="text-xl font-semibold">{snapshot.holds.filter(h=>h.state==="held").length}</dd></div>
    <div className="rounded-lg border border-border p-3"><dt className="text-xs text-muted-foreground">Recovery receipts</dt><dd className="text-xl font-semibold">{snapshot.recovery.length}</dd></div>
   </dl>
   <h3 className="mt-5 font-semibold">Capacity holds</h3>
   {snapshot.holds.length===0?<p className="text-sm text-muted-foreground">No hold records in this snapshot.</p>:<ul className="mt-2 grid gap-2 sm:grid-cols-2">{snapshot.holds.map(h=><li key={h.slot} className="rounded-lg border border-border p-3 text-sm">Slot {h.slot} · {h.state}<p className="text-xs text-muted-foreground">Expiry: {new Date(h.expiresAt).toLocaleString()}</p></li>)}</ul>}
   <h3 className="mt-5 font-semibold">Durable recovery receipts</h3>
   {snapshot.recovery.length===0?<p className="text-sm text-muted-foreground">No recovery receipts in this snapshot.</p>:<ul className="mt-2 grid gap-2 sm:grid-cols-2">{snapshot.recovery.map(j=><li key={j.requestId} className="rounded-lg border border-border p-3 text-sm"><p>Slot {j.slot} · {j.state}{j.released?" · release recorded":""}</p><p className="break-all text-xs text-muted-foreground">{j.requestId}</p><p className="mt-1 text-xs">Reconciliation attempts: {j.fence}/3 · {j.result??"No final result"}</p></li>)}</ul>}
  </>}
 </>;
}
export default function CloudCapacityReadout(){
 const owner=useAuthStore(s=>s.isAuthenticated?s.user?.id:null);
 const staging=isCapacityStaging(import.meta.env.VITE_SUPABASE_URL);
 return <section aria-labelledby="capacity-readout-title" className="rounded-2xl border border-border bg-card p-5 sm:p-7">
  <h2 id="capacity-readout-title" className="text-xl font-semibold">Capacity &amp; recovery records</h2>
  <p className="mt-2 text-sm text-muted-foreground">Account-scoped rehearsal metadata only. No actual compute is reserved or running. No provider credentials, remote execution or activation controls are available here.</p>
  {!staging?<p className="mt-3 text-sm text-muted-foreground">Hosted rehearsal records are available only in the designated staging environment.</p>:!owner?<p className="mt-3 text-sm text-muted-foreground">Sign in to review your own records.</p>:<OwnerReadout key={owner} owner={owner}/>}
 </section>;
}
