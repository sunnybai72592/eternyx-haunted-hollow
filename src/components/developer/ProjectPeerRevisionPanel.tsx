import {useState,useRef,useEffect} from "react";
import {Button} from "@/components/ui/button";
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from "@/components/ui/card";
import {Textarea} from "@/components/ui/textarea";
import {exportPeerRevision,verifyPeerRevision,reviewPeerRevision,mergePeerRevision,PEER_REVISION_LIMIT} from "@/lib/developerPeerRevision.mjs";
import {normalizeDeveloperProject} from "@/lib/developerProjectLab.mjs";
type Project=ReturnType<typeof normalizeDeveloperProject>;
export default function ProjectPeerRevisionPanel({project,baseline,onApply}:{project:Project;baseline:Project|null;onApply:(next:Project,expected:string)=>boolean}){
 const [raw,setRaw]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [review,setReview]=useState<{base:Project;incoming:Project;signature:string}|null>(null);
 const [choices,setChoices]=useState<Record<string,string>>({});
 const signature=JSON.stringify([project,baseline]);
 const latest=useRef(signature);latest.current=signature;
 const epoch=useRef(0);
 useEffect(()=>()=>{epoch.current++;},[]);
 const stale=!!review&&review.signature!==signature;
 const rows=review&&!stale?reviewPeerRevision(review.base,project,review.incoming):[];
 const conflicts=rows.filter(row=>row.state==="conflict");
 const download=async()=>{
  if(!baseline||busy||!window.confirm("Export full source of the saved baseline and working revision? Remove secrets first; share only with trusted collaborators."))return;
  const token=++epoch.current;setBusy(true);setMessage("");
  try{
   const data=await exportPeerRevision(baseline,project);
   if(token!==epoch.current||latest.current!==signature)return;
   const url=URL.createObjectURL(new Blob([data],{type:"application/json;charset=utf-8"}));
   const link=document.createElement("a");link.href=url;link.download="eternyx-peer-revision.json";link.click();URL.revokeObjectURL(url);
   setMessage("Source-bearing peer revision exported. No upload or sharing was performed.");
  }catch(e){if(token===epoch.current)setMessage(e instanceof Error?e.message:"Export refused.");}
  finally{if(token===epoch.current)setBusy(false);}
 };
 const inspect=async()=>{
  if(!baseline||busy)return;
  const token=++epoch.current;setBusy(true);setReview(null);setChoices({});setMessage("");
  try{
   const packet=await verifyPeerRevision(raw,baseline);
   if(token!==epoch.current||latest.current!==signature)return;
   setReview({...packet,signature});setRaw("");setMessage("Checksums and common saved baseline verified. Review before applying.");
  }catch(e){if(token===epoch.current)setMessage(e instanceof Error?e.message:"Peer revision refused.");}
  finally{if(token===epoch.current)setBusy(false);}
 };
 const apply=()=>{
  if(!review||stale||busy)return;
  try{
   const next=mergePeerRevision(review.base,project,review.incoming,choices);
   if(!window.confirm("Apply reviewed file changes to your working project? Nothing is saved or executed automatically."))return;
   if(latest.current!==signature||!onApply(next,JSON.stringify(project)))throw Error("Working project changed. Review again.");
   setReview(null);setChoices({});setMessage("Merged into working project with an undo checkpoint. Save explicitly.");
  }catch(e){setMessage(e instanceof Error?e.message:"Merge refused.");}
 };
 return <Card className="min-w-0 border-slate-800 bg-slate-900/70 text-white"><CardHeader><CardTitle>Peer revision exchange</CardTitle><CardDescription className="text-slate-400">Exchange a source-bearing revision with a trusted collaborator using the same original saved project. File-level three-way merge; no live synchronization or authenticated authorship.</CardDescription></CardHeader>
 <CardContent className="space-y-3">
 {!baseline&&<p className="text-xs text-amber-200">Save or restore the shared baseline before exchanging revisions.</p>}
 <Button size="sm" variant="outline" disabled={!baseline||busy} onClick={()=>void download()}>Export peer revision packet</Button>
 <label className="block text-xs">Received peer revision JSON<Textarea aria-label="Received peer revision JSON" maxLength={PEER_REVISION_LIMIT} disabled={busy} value={raw} onChange={e=>{setRaw(e.target.value);setReview(null);setChoices({});}}/></label>
 <Button size="sm" variant="outline" disabled={!baseline||busy||!raw.trim()} onClick={()=>void inspect()}>Verify and review peer revision</Button>
 {message&&<p role="status" className="text-xs break-words text-slate-300">{message}</p>}
 {stale&&<p className="text-xs text-amber-200">Working project or baseline changed. Reimport and review the packet.</p>}
 {!!rows.length&&<div className="space-y-2">
 <p className="text-xs">{conflicts.length} conflicting file(s). Non-conflicting edits merge by file. Project name stays local; checksums do not authenticate the sender.</p>
 {rows.filter(row=>row.state!=="same").map(row=><div key={row.key} className="space-y-2 rounded border border-slate-700 p-2 text-xs">
 <p className="break-all font-semibold">{row.ours?.name||row.theirs?.name||row.before?.name} · {row.state}</p>
 <details><summary>Review complete local and incoming source</summary><div className="grid gap-2 md:grid-cols-2">{[["Local",row.ours],["Incoming",row.theirs]].map(([label,value])=><div key={String(label)}><p>{String(label)}</p><pre className="max-h-48 overflow-auto break-all whitespace-pre-wrap">{typeof value==="object"&&value?value.content:"(deleted or absent)"}</pre></div>)}</div></details>
 {row.state==="conflict"&&<select aria-label={"Resolve "+row.key} className="w-full rounded border border-slate-700 bg-slate-950 p-2" value={choices[row.key]||""} onChange={e=>setChoices(old=>({...old,[row.key]:e.target.value}))}><option value="">Choose resolution</option><option value="local">Keep local file</option><option value="incoming">Accept incoming file</option></select>}
 </div>)}
 <Button size="sm" disabled={busy||stale||conflicts.some(row=>!choices[row.key])} onClick={apply}>Apply reviewed peer revision</Button>
 </div>}
 </CardContent></Card>;
}
