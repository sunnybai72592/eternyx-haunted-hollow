import {useEffect,useRef,useState} from "react";
import {Link} from "react-router-dom";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {supabase} from "@/integrations/supabase/client";
import {useAuthStore} from "@/store/authStore";
import {prepareWorkspaceArtifact,verifyArtifactProjects,workspaceArtifactNotePayload,verifyArtifactReceipt} from "@/lib/workspaceArtifactHandoff.mjs";

type Source="developer"|"ai"|"education";
type Draft={source:Source;owner:string;title:string;body:string};
type Project={id:string;name:string};
export default function WorkspaceArtifactSave({source,buildArtifact}:{source:Source;buildArtifact:()=>string}){
 const owner=useAuthStore(state=>state.user?.id ?? null);
 const authLoading=useAuthStore(state=>state.isLoading);
 const [draft,setDraft]=useState<Draft|null>(null);
 const [projects,setProjects]=useState<Project[]>([]);
 const [projectId,setProjectId]=useState("");
 const [title,setTitle]=useState("");
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const [saved,setSaved]=useState(false);
 const epoch=useRef(0),lock=useRef(false);
 const latest=useRef({owner,source,buildArtifact});
 latest.current={owner,source,buildArtifact};
 const reset=()=>{
  epoch.current++;lock.current=false;setDraft(null);setProjects([]);setProjectId("");setTitle("");
  setBusy(false);setError("");setMessage("");setSaved(false);
 };
 useEffect(()=>{reset();return ()=>{epoch.current++;lock.current=false;};},[owner,source]);
 const current=(token:number,id:string)=>epoch.current===token&&latest.current.owner===id&&
   useAuthStore.getState().user?.id===id;
 const identity=async(token:number,id:string)=>{
  const verified=await supabase.auth.getUser();
  if(!current(token,id)||verified.error||verified.data.user?.id!==id)
    throw Error("Account verification changed. Sign in again.");
 };
 const prepare=async()=>{
  if(!owner||authLoading||lock.current)return;
  const id=owner,token=++epoch.current;
  lock.current=true;setBusy(true);setError("");setMessage("");setSaved(false);
  setDraft(null);setProjects([]);setProjectId("");
  try{
   const snapshot=prepareWorkspaceArtifact(source,buildArtifact());
   await identity(token,id);
   const result=await (supabase as any).from("workspace_projects").select("id,owner_id,name,status",{count:"exact"})
    .eq("owner_id",id).eq("status","active").order("name",{ascending:true}).limit(100);
   if(result.error)throw Error("Private projects are unavailable.");
   const rows=verifyArtifactProjects(result.data,result.count,id);
   await identity(token,id);
   if(prepareWorkspaceArtifact(latest.current.source,latest.current.buildArtifact()).body!==snapshot.body)
     throw Error("Artifact changed. Open a new preview.");
   setDraft({...snapshot,owner:id} as Draft);setProjects(rows);setTitle(snapshot.title);
  }catch(e){if(current(token,id))setError(e instanceof Error?e.message:"Could not prepare artifact.");}
  finally{if(current(token,id)){lock.current=false;setBusy(false);}}
 };
 const save=async()=>{
  if(!owner||authLoading||!draft||draft.owner!==owner||!projects.some(p=>p.id===projectId)||lock.current||saved)return;
  const id=owner,token=epoch.current,target=projectId;
  lock.current=true;setBusy(true);setError("");setMessage("");
  let attempted=false;
  try{
   await identity(token,id);
   const project=await (supabase as any).from("workspace_projects").select("id,owner_id,status")
    .eq("id",target).eq("owner_id",id).eq("status","active").maybeSingle();
   if(project.error||!project.data)throw Error("Selected project is no longer available.");
   await identity(token,id);
   const snapshot=prepareWorkspaceArtifact(latest.current.source,latest.current.buildArtifact());
   const payload=workspaceArtifactNotePayload({draft,current:snapshot,owner:id,project:project.data,title});
   if(!current(token,id))return;
   attempted=true;
   const result=await (supabase as any).from("workspace_items").insert({...payload,kind:"note"}).select("id,owner_id,project_id,kind").single();
   if(result.error||!verifyArtifactReceipt(result.data,payload))throw Error("Save could not be confirmed.");
   await identity(token,id);
   setSaved(true);setDraft(null);setProjects([]);setTitle("");setProjectId("");
   setMessage("Artifact saved as a private Workspace note.");
  }catch(e){
   if(current(token,id)){
    if(attempted){setDraft(null);setProjects([]);setProjectId("");setTitle("");setError("Save outcome could not be confirmed. Check Workspace before attempting another save.");}
    else setError(e instanceof Error?e.message:"Artifact save blocked.");
   }
  }finally{if(current(token,id)){lock.current=false;setBusy(false);}}
 };
 if(!owner)return <p className="text-xs text-muted-foreground">Sign in to save a private Workspace snapshot.</p>;
 const visible=draft?.owner===owner&&draft.source===source;
 return <div className="min-w-0 space-y-2 text-sm">
  <Button type="button" size="sm" variant="outline" disabled={busy||authLoading||Boolean(visible)} onClick={()=>void prepare()}>Save to Workspace</Button>
  {visible&&draft&&<section aria-label="Review private Workspace artifact" className="space-y-3 rounded-lg border border-border bg-card p-3 text-card-foreground">
   <p>Review this exact text snapshot before copying it to your private project. Remove sensitive material at the source first. It is not shared with teams, executed, or automatically synchronized.</p>
   <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words text-xs">{draft.body}</pre>
   <label className="block text-sm">Active private project
    <select value={projectId} disabled={busy} onChange={e=>setProjectId(e.target.value)} className="mt-1 block w-full rounded-md border border-input bg-background p-2">
     <option value="">Choose a project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
   </label>
   {!projects.length&&<p>No active projects. <Link className="underline" to="/workspace">Create one in Workspace</Link> first.</p>}
   <label className="block text-sm">Note title
    <Input value={title} maxLength={160} disabled={busy} onChange={e=>setTitle(e.target.value)}/>
   </label>
   <div className="flex flex-wrap gap-2">
    <Button type="button" disabled={busy||!projectId||!title.trim()} onClick={()=>void save()}>Confirm private save</Button>
    <Button type="button" variant="outline" disabled={busy} onClick={reset}>Cancel</Button>
   </div>
  </section>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  {message&&<p role="status" className="text-xs">{message} <Link className="underline" to="/workspace">Open Workspace</Link></p>}
 </div>;
}
