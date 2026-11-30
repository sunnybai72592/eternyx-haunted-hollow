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
