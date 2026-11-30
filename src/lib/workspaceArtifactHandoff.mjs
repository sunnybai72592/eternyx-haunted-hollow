// Explicit private note snapshots, never executable artifacts, auto-sharing or a provider call.
export const WORKSPACE_ARTIFACT_SOURCES=Object.freeze({
 developer:Object.freeze({title:"Developer project preflight",label:"Developer Studio",route:"/developer-studio/project-lab"}),
 ai:Object.freeze({title:"AI writing response",label:"AI Arsenal",route:"/ai-arsenal/writing"}),
 education:Object.freeze({title:"Study focus checklist",label:"Education",route:"/education/study-paths"}),
});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function prepareWorkspaceArtifact(source,content){
 if(!Object.hasOwn(WORKSPACE_ARTIFACT_SOURCES,source)||typeof content!=="string"||!content.trim()||content.includes("\0"))
   throw Error("Artifact unavailable or invalid.");
 const meta=WORKSPACE_ARTIFACT_SOURCES[source];
 const body="ETERNYX "+meta.label+" — private snapshot\nSource: "+meta.route+"\n\n"+content;
 if(body.length>12000)throw Error("Artifact exceeds the 12,000-character note limit. Use the existing download or copy option instead; nothing was truncated.");
 return {source,title:meta.title,body};
}
export function verifyArtifactProjects(rows,count,owner){
 if(!UUID.test(owner)||!Array.isArray(rows)||!Number.isInteger(count)||count!==rows.length||count>100||
   new Set(rows.map(r=>r?.id)).size!==rows.length||
   rows.some(r=>!UUID.test(r?.id)||r.owner_id!==owner||r.status!=="active"||typeof r.name!=="string"||!r.name.trim()||r.name.length>120))
   throw Error("Active private project list could not be verified.");
 return rows.map(({id,name})=>({id,name}));
}
export function workspaceArtifactNotePayload({draft,current,owner,project,title}){
 if(!draft||!current||draft.owner!==owner||!UUID.test(owner)||!UUID.test(project?.id)||project.owner_id!==owner||
   project.status!=="active"||draft.source!==current.source||draft.body!==current.body||
   typeof title!=="string"||!title.trim()||title.trim().length>160||title.includes("\0"))
   throw Error("Account, project or artifact changed. Reopen the preview before saving.");
 return {owner_id:owner,project_id:project.id,kind:"note",title:title.trim(),note_text:current.body};
}
export function verifyArtifactReceipt(row,payload){
 return Boolean(row&&UUID.test(row.id)&&row.owner_id===payload.owner_id&&row.project_id===payload.project_id&&row.kind==="note");
}

// Snapshot headers are user-editable hints, NOT authenticated provenance.
// Never derive navigation from arbitrary note text.
export function identifyWorkspaceArtifact(item){
 if(item?.kind!=="note"||typeof item.note_text!=="string"||item.note_text.length>12000||item.note_text.includes("\0"))return null;
 for(const [source,meta] of Object.entries(WORKSPACE_ARTIFACT_SOURCES)){
  const prefix="ETERNYX "+meta.label+" — private snapshot\nSource: "+meta.route+"\n\n";
  if(item.note_text.startsWith(prefix)&&item.note_text.slice(prefix.length).trim())
   return {source,label:meta.label,route:meta.route};
 }
 return null;
}
export function workspaceArtifactCatalog(projects,items,owner,{source="all",status="all",query="",page=0}={}){
 if(!UUID.test(owner)||!Array.isArray(projects)||projects.length>100||!Array.isArray(items)||items.length>5000||
   !["all",...Object.keys(WORKSPACE_ARTIFACT_SOURCES)].includes(source)||
   !["all","active","archived"].includes(status)||typeof query!=="string"||query.length>120||
   !Number.isSafeInteger(page)||page<0)throw Error("Invalid artifact library scope.");
 const byProject=new Map();
 for(const p of projects){
  if(!UUID.test(p?.id)||p.owner_id!==owner||byProject.has(p.id)||!["active","archived"].includes(p.status)||
    typeof p.name!=="string"||!p.name.trim()||p.name.length>120)throw Error("Invalid private project snapshot.");
  byProject.set(p.id,p);
 }
 const seen=new Set(),records=[];
 const counts={developer:0,ai:0,education:0};
 for(const item of items){
  const p=byProject.get(item?.project_id);
  if(!UUID.test(item?.id)||item.owner_id!==owner||!p||seen.has(item.id))throw Error("Invalid private item snapshot.");
  seen.add(item.id);
  const artifact=identifyWorkspaceArtifact(item);
  if(!artifact)continue;
  if(typeof item.title!=="string"||!item.title.trim()||item.title.length>160||
    typeof item.created_at!=="string"||!Number.isFinite(Date.parse(item.created_at)))
    throw Error("Invalid artifact metadata.");
  counts[artifact.source]++;
  records.push({id:item.id,projectId:p.id,projectName:p.name,projectStatus:p.status,title:item.title,
    createdAt:item.created_at,...artifact});
 }
 const phrase=query.trim().toLocaleLowerCase();
 const filtered=records.filter(r=>(source==="all"||r.source===source)&&(status==="all"||r.projectStatus===status)&&
   (!phrase||(r.title+" "+r.projectName+" "+r.label).toLocaleLowerCase().includes(phrase)));
 filtered.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)||a.id.localeCompare(b.id));
 const pageSize=10,pages=Math.max(1,Math.ceil(filtered.length/pageSize)),index=Math.min(page,pages-1);
 return {counts,total:records.length,matching:filtered.length,page:index,pages,rows:filtered.slice(index*pageSize,(index+1)*pageSize)};
}
