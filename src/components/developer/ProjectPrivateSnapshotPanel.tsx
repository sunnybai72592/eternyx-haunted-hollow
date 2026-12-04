import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from "@/components/ui/card";
import {supabase} from "@/integrations/supabase/client";
import {useAuthStore} from "@/store/authStore";
import {normalizeDeveloperProject} from "@/lib/developerProjectLab.mjs";
import {verifyArtifactProjects} from "@/lib/workspaceArtifactHandoff.mjs";
import {createPrivateDeveloperSnapshot,restorePrivateDeveloperSnapshot,verifySnapshotCatalog,PRIVATE_SNAPSHOT_PREFIX,developerSnapshotsEnabled} from "@/lib/developerPrivateSnapshot.mjs";
type Project=ReturnType<typeof normalizeDeveloperProject>;
type Scope={owner:string;projectId:string};
type Snapshot={id:string;title:string;revision:number};
const enabled=developerSnapshotsEnabled(import.meta.env);
export default function ProjectPrivateSnapshotPanel({project,onRestore}:{project:Project;onRestore:(next:Project,expected:string)=>boolean}){
 const owner=useAuthStore(s=>s.user?.id??null);
 const loading=useAuthStore(s=>s.isLoading);
 const [projects,setProjects]=useState<Array<{id:string;name:string}>>([]);
 const [target,setTarget]=useState("");
 const [catalog,setCatalog]=useState<Snapshot[]>([]);
 const [selected,setSelected]=useState("");
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [verifiedOwner,setVerifiedOwner]=useState("");
 const lock=useRef(false),epoch=useRef(0);
 const signature=JSON.stringify(project);
 const latest=useRef({owner,signature,target});latest.current={owner,signature,target};
 useEffect(()=>{
  epoch.current++;lock.current=false;setBusy(false);setProjects([]);setTarget("");setCatalog([]);setSelected("");setVerifiedOwner("");setMessage("");
  return ()=>{epoch.current++;lock.current=false;};
 },[owner]);
 const current=(id:string,token:number)=>enabled&&epoch.current===token&&latest.current.owner===id&&useAuthStore.getState().user?.id===id;
 const identity=async(id:string,token:number)=>{
  const verified=await supabase.auth.getUser();
  if(!current(id,token)||verified.error||verified.data.user?.id!==id||verified.data.user?.is_anonymous)throw Error("Account verification changed. Sign in again.");
 };
 const run=async(action:(id:string,token:number)=>Promise<void>)=>{
  if(!enabled||!owner||loading||lock.current)return;
  const id=owner,token=++epoch.current;
  lock.current=true;setBusy(true);setMessage("");
  try{await identity(id,token);await action(id,token);}
  catch(e){if(current(id,token))setMessage(e instanceof Error?e.message:"Snapshot operation refused.");}
  finally{if(current(id,token)){lock.current=false;setBusy(false);}}
 };
 const readProjects=()=>void run(async(id,token)=>{
  setProjects([]);setCatalog([]);setTarget("");setSelected("");setVerifiedOwner("");
  const {data,count,error}=await (supabase as any).from("workspace_projects").select("id,owner_id,name,status",{count:"exact"}).eq("owner_id",id).eq("status","active").order("name").limit(100);
  if(error)throw Error("Private Workspace projects unavailable.");
  const rows=verifyArtifactProjects(data,count,id);await identity(id,token);
  setProjects(rows);setVerifiedOwner(id);setMessage("Active private projects verified.");
 });
 const verifyTarget=async(scope:Scope,token:number)=>{
  const result=await (supabase as any).from("workspace_projects").select("id,owner_id,status").eq("id",scope.projectId).eq("owner_id",scope.owner).eq("status","active").maybeSingle();
  await identity(scope.owner,token);
  if(result.error||!result.data||result.data.id!==scope.projectId||result.data.owner_id!==scope.owner||result.data.status!=="active"||latest.current.target!==scope.projectId)throw Error("Selected private project unavailable.");
 };
 const save=()=>void run(async(id,token)=>{
  if(verifiedOwner!==id||!projects.some(p=>p.id===target))return;
  const body=await createPrivateDeveloperSnapshot(project);
  await verifyTarget({owner:id,projectId:target},token);
  if(latest.current.signature!==signature)throw Error("Working project changed. Review again.");
  if(!window.confirm("Save the complete project source to your private staging Workspace? Remove credentials and secrets first. A new note will be created."))return;
  if(!current(id,token)||latest.current.signature!==signature)return;
  const title=("Developer source — "+project.name).slice(0,160);
  const result=await (supabase as any).from("workspace_items").insert({owner_id:id,project_id:target,kind:"note",title,note_text:body}).select("id,owner_id,project_id,kind,note_text").single();
  await identity(id,token);
  if(result.error||!result.data?.id||result.data.owner_id!==id||result.data.project_id!==target||result.data.kind!=="note"||result.data.note_text!==body)throw Error("Save outcome unconfirmed. Check Workspace before retrying.");
  setCatalog([]);setSelected("");setMessage("Verified private source snapshot saved. Refresh snapshot list to reopen.");
 });
 const list=()=>void run(async(id,token)=>{
  setCatalog([]);setSelected("");
  if(verifiedOwner!==id||!target)return;
  await verifyTarget({owner:id,projectId:target},token);
  const {data,count,error}=await (supabase as any).from("workspace_items").select("id,owner_id,project_id,kind,title,revision",{count:"exact"}).eq("owner_id",id).eq("project_id",target).eq("kind","note").like("note_text",PRIVATE_SNAPSHOT_PREFIX+"%").order("created_at",{ascending:false}).limit(100);
  if(error)throw Error("Private snapshot list unavailable.");
  const rows=verifySnapshotCatalog(data,count,id,target);
  await verifyTarget({owner:id,projectId:target},token);setCatalog(rows);setMessage("Verified "+rows.length+" source snapshot(s).");
 });
 const restore=()=>void run(async(id,token)=>{
  const row=catalog.find(x=>x.id===selected);if(verifiedOwner!==id||!row)return;
  await verifyTarget({owner:id,projectId:target},token);
  const result=await (supabase as any).from("workspace_items").select("id,owner_id,project_id,kind,revision,note_text").eq("id",row.id).eq("owner_id",id).eq("project_id",target).eq("revision",row.revision).eq("kind","note").maybeSingle();
  if(result.error||!result.data)throw Error("Snapshot changed. Refresh the list.");
  const next=await restorePrivateDeveloperSnapshot(result.data,{owner:id,projectId:target,id:row.id,revision:row.revision,newId:crypto.randomUUID()});
  await verifyTarget({owner:id,projectId:target},token);
  if(latest.current.signature!==signature)throw Error("Working project changed. Reopen the snapshot.");
  if(!window.confirm("Open verified snapshot "+next.name+" as a new unsaved local project? No code will run."))return;
  if(!current(id,token)||latest.current.signature!==signature||!onRestore(next,signature))throw Error("Restore cancelled or project changed.");
  setMessage("Opened an independent working copy. Save locally if needed.");
 });
 if(!enabled)return null;
 const visible=!!owner&&verifiedOwner===owner;
 return <Card className="border-slate-800 bg-slate-900/70 text-white"><CardHeader><CardTitle>Private Workspace source snapshots</CardTitle><CardDescription className="text-slate-400">Staging pilot. Save and recover small complete projects through private Workspace notes. Full source is stored; never include secrets. No automatic synchronization, sharing or execution.</CardDescription></CardHeader>
 <CardContent className="space-y-3">{!owner?<p>Sign in to use private snapshots.</p>:<>
 <Button size="sm" variant="outline" disabled={busy||loading} onClick={readProjects}>Load private snapshot destinations</Button>
 {visible&&<><label className="block text-sm">Private Workspace project<select className="block w-full rounded border border-slate-700 bg-slate-950 p-2" disabled={busy} value={target} onChange={e=>{setTarget(e.target.value);setCatalog([]);setSelected("");}}><option value="">Choose project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy||!target} onClick={save}>Save private source snapshot</Button><Button size="sm" variant="outline" disabled={busy||!target} onClick={list}>Refresh private source snapshots</Button></div>
 {!!catalog.length&&<><label className="block text-sm">Source snapshot<select className="block w-full rounded border border-slate-700 bg-slate-950 p-2" disabled={busy} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose snapshot</option>{catalog.map(row=><option key={row.id} value={row.id}>{row.title} · v{row.revision}</option>)}</select></label><Button size="sm" disabled={busy||!selected} onClick={restore}>Open verified private snapshot</Button></>}
 </>}{message&&<p role="status" className="text-xs break-words">{message}</p>}</>}</CardContent></Card>;
}
