import {useState,useRef,useEffect} from "react";
import {Button} from "@/components/ui/button";
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from "@/components/ui/card";
import {normalizeDeveloperProject} from "@/lib/developerProjectLab.mjs";
import {prepareHostedDeveloperJob,reviewHostedDeveloperJob,HOSTED_JOB_LIMITS} from "@/lib/developerHostedJob.mjs";
type Project=ReturnType<typeof normalizeDeveloperProject>;
export default function ProjectHostedJobPanel({project}:{project:Project}){
 const entries=project.files.filter(f=>f.name.endsWith(".js"));
 const [entry,setEntry]=useState("");
 const selected=entries.some(f=>f.name===entry)?entry:entries[0]?.name||"";
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [review,setReview]=useState<{signature:string;report:Awaited<ReturnType<typeof reviewHostedDeveloperJob>>}|null>(null);
 const signature=JSON.stringify([project,selected]);
 const latest=useRef(signature);latest.current=signature;
 const epoch=useRef(0);
 useEffect(()=>()=>{epoch.current++;},[]);
 const prepare=async(exportPacket:boolean)=>{
  if(busy||!selected)return;
  if(exportPacket&&!window.confirm("Export all JavaScript and JSON project source in a hosted job packet? Remove secrets first. Nothing is uploaded or executed."))return;
  const token=++epoch.current;setBusy(true);setMessage("");setReview(null);
  try{
   const raw=await prepareHostedDeveloperJob(project,selected,crypto.randomUUID());
   const report=await reviewHostedDeveloperJob(raw);
   if(token!==epoch.current||latest.current!==signature)return;
   setReview({signature,report});
   if(exportPacket){
    const url=URL.createObjectURL(new Blob([raw],{type:"application/json;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="eternyx-hosted-node-job.json";a.click();URL.revokeObjectURL(url);
    setMessage("Source-bearing job packet exported. No remote execution or upload.");
   }
  }catch(e){if(token===epoch.current)setMessage(e instanceof Error?e.message:"Job preparation refused.");}
  finally{if(token===epoch.current)setBusy(false);}
 };
 return <Card className="border-slate-800 bg-slate-900/70 text-white"><CardHeader><CardTitle>Hosted Node.js job preparation</CardTitle><CardDescription className="text-slate-400">Prepare a checksum-bound JavaScript/JSON job for offline operator review. Remote execution is locked. Browser-only code may not run in Node; packages are not installed.</CardDescription></CardHeader>
 <CardContent className="space-y-3">
 <label className="block text-sm">Node ESM entry<select aria-label="Node ESM entry" disabled={busy} value={selected} onChange={e=>setEntry(e.target.value)} className="block w-full rounded border border-slate-700 bg-slate-950 p-2">{!entries.length&&<option value="">Add a JavaScript file first</option>}{entries.map(f=><option key={f.name} value={f.name}>{f.name}</option>)}</select></label>
 <p className="text-xs text-slate-400">Proposed host ceilings: {HOSTED_JOB_LIMITS.vcpus} vCPU · {HOSTED_JOB_LIMITS.memoryMiB} MiB RAM · {HOSTED_JOB_LIMITS.wallSeconds}s wall time · {HOSTED_JOB_LIMITS.outputBytes/1024} KiB output. Deny network, secrets and package installs. These limits are NOT yet enforced by a host.</p>
 <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy||!selected} onClick={()=>void prepare(false)}>Validate hosted job packet</Button><Button size="sm" variant="outline" disabled={busy||!selected} onClick={()=>void prepare(true)}>Export hosted job packet</Button></div>
 {review&&<p role="status" className="text-xs text-slate-300">{review.signature!==signature?"Job review stale. Validate again.":review.report.fileCount+" files · "+review.report.sourceBytes+" UTF-8 source bytes · packet verified · execution locked"}</p>}
 {message&&<p role="status" className="text-xs break-words">{message}</p>}
 <p className="text-xs text-amber-200">No execution admission, authenticated owner binding, remote adapter or provider quota verified. Budget is zero.</p>
 </CardContent></Card>;
}
