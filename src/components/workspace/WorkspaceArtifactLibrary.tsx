import {useMemo,useState} from "react";
import {Link} from "react-router-dom";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {useAuthStore} from "@/store/authStore";
import {WORKSPACE_ARTIFACT_SOURCES,workspaceArtifactCatalog} from "@/lib/workspaceArtifactHandoff.mjs";
import type {Database} from "@/integrations/supabase/types";

type Project=Database["public"]["Tables"]["workspace_projects"]["Row"];
type Item=Database["public"]["Tables"]["workspace_items"]["Row"];
type Props={owner:string;projects:Project[];items:Item[];disabled:boolean;onOpen:(projectId:string,itemId:string)=>void};
export default function WorkspaceArtifactLibrary({owner,projects,items,disabled,onOpen}:Props){
 const [source,setSource]=useState("all"),[status,setStatus]=useState("all"),[query,setQuery]=useState(""),[page,setPage]=useState(0);
 const account=useAuthStore(state=>state.user?.id??null);
 const result=useMemo(()=>{
  if(disabled||account!==owner)return null;
  try{return workspaceArtifactCatalog(projects,items,owner,{source,status,query,page});}catch{return null;}
 },[owner,account,projects,items,disabled,source,status,query,page]);
 if(account!==owner)return null;
 return <section aria-label="Cross-pillar artifact library" className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
  <div>
   <h2 className="text-xl font-semibold">Cross-pillar artifact library</h2>
   <p className="mt-1 text-sm text-muted-foreground">Browse private note snapshots saved from Developer Studio, AI Arsenal and Education, including archived projects. Source labels are editable note headers, not verified provenance or live synchronization.</p>
  </div>
  {!result?<p role="status" className="text-sm text-muted-foreground">Artifact library unavailable until the private Workspace snapshot is refreshed.</p>:<>
   <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
    {Object.entries(WORKSPACE_ARTIFACT_SOURCES).map(([key,meta]: [string, any])=><Button key={key} type="button" variant={source===key?"default":"outline"}
     aria-pressed={source===key} onClick={()=>{setSource(source===key?"all":key);setPage(0);}} className="h-auto min-h-11 justify-between whitespace-normal text-left">
     {meta.label}<span className="ml-2 tabular-nums">{result.counts[key]}</span>
    </Button>)}
   </div>
   <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    <label className="space-y-1 text-sm">Source
     <select className="block min-h-10 w-full rounded-md border border-border bg-background p-2" value={source} onChange={e=>{setSource(e.target.value);setPage(0);}}>
      <option value="all">All sources</option>{Object.entries(WORKSPACE_ARTIFACT_SOURCES).map(([key,meta]: [string, any])=><option key={key} value={key}>{meta.label}</option>)}
     </select>
    </label>
    <label className="space-y-1 text-sm">Project status
     <select className="block min-h-10 w-full rounded-md border border-border bg-background p-2" value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}>
      <option value="all">All projects</option><option value="active">Active</option><option value="archived">Archived</option>
     </select>
    </label>
    <label className="space-y-1 text-sm">Search titles and projects
     <Input value={query} maxLength={120} onChange={e=>{setQuery(e.target.value);setPage(0);}} placeholder="Find an artifact"/>
    </label>
   </div>
   <p role="status" className="text-xs text-muted-foreground">{result.matching} matching of {result.total} recognized snapshots · page {result.page+1} of {result.pages}</p>
   <div className="divide-y divide-border">
    {result.rows.map(row=><article key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
     <div className="min-w-0 flex-1">
      <p className="break-words text-sm font-medium">{row.title}</p>
      <p className="break-words text-xs text-muted-foreground">{row.label} · {row.projectName} · {row.projectStatus} · {new Date(row.createdAt).toLocaleDateString()}</p>
     </div>
     <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" onClick={()=>{if(useAuthStore.getState().user?.id===owner)onOpen(row.projectId,row.id);}}>Open saved note</Button>
      <Button asChild size="sm" variant="ghost"><Link to={row.route}>Open source tool</Link></Button>
     </div>
    </article>)}
    {!result.rows.length&&<p className="py-3 text-sm text-muted-foreground">No matching artifact snapshots. Save a result from a connected pillar or adjust the filters.</p>}
   </div>
   <div className="flex flex-wrap gap-2">
    <Button type="button" variant="outline" size="sm" disabled={result.page===0} onClick={()=>setPage(result.page-1)}>Previous</Button>
    <Button type="button" variant="outline" size="sm" disabled={result.page+1>=result.pages} onClick={()=>setPage(result.page+1)}>Next</Button>
    <Button type="button" variant="ghost" size="sm" onClick={()=>{setSource("all");setStatus("all");setQuery("");setPage(0);}}>Reset filters</Button>
   </div>
  </>}
 </section>;
}
