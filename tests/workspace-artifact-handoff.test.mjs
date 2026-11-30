import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {prepareWorkspaceArtifact,verifyArtifactProjects,workspaceArtifactNotePayload,verifyArtifactReceipt,identifyWorkspaceArtifact,workspaceArtifactCatalog} from "../src/lib/workspaceArtifactHandoff.mjs";
const id=n=>String(n).repeat(8)+"-1111-4111-8111-"+String(n).repeat(12);
const owner=id(1),project={id:id(2),owner_id:owner,name:"Private",status:"active"};
test("three known artifact sources create bounded exact inert snapshots",()=>{
 for(const source of ["developer","ai","education"]){
  const snap=prepareWorkspaceArtifact(source,"Exact\ntext");
  assert.equal(snap.source,source);assert.ok(snap.body.endsWith("Exact\ntext"));
 }
 for(const [source,body] of [["unknown","text"],["ai",""],["ai","x".repeat(12000)],["ai","x\0y"]])
  assert.throws(()=>prepareWorkspaceArtifact(source,body));
});
test("project directory rejects incomplete, foreign, archived and duplicate rows",()=>{
 assert.deepEqual(verifyArtifactProjects([project],1,owner),[{id:project.id,name:"Private"}]);
 for(const [rows,count] of [[[project],2],[[{...project,owner_id:id(3)}],1],[[{...project,status:"archived"}],1],[[project,project],2]])
  assert.throws(()=>verifyArtifactProjects(rows,count,owner));
});
test("save payload requires current same-owner artifact and active project, receipt must match",()=>{
 const current=prepareWorkspaceArtifact("ai","Exact response");
 const args={draft:{...current,owner},current,owner,project,title:" Reviewed "};
 const p=workspaceArtifactNotePayload(args);
 assert.deepEqual(p,{owner_id:owner,project_id:project.id,kind:"note",title:"Reviewed",note_text:current.body});
 assert.equal(verifyArtifactReceipt({...p,id:id(4)},p),true);
 assert.equal(verifyArtifactReceipt({...p,id:id(4),owner_id:id(3)},p),false);
 for(const patch of [{owner:id(3)},{project:{...project,status:"archived"}},{current:prepareWorkspaceArtifact("ai","changed")},{title:" "}])
  assert.throws(()=>workspaceArtifactNotePayload({...args,...patch}));
});
test("source interfaces use actual bounded output and explicit save confirmation",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 assert.ok(read("src/pages/DeveloperProjectLab.tsx").includes("buildArtifact={()=>exportDeveloperPreflight(preflight)}"));
 assert.ok(read("src/pages/AIWritingStudio.tsx").includes('AIWritingStudioContent key={owner ?? "anonymous"}'));
 assert.ok(read("src/pages/EducationStudyPaths.tsx").includes("buildArtifact={()=>buildStudyFocusChecklist"));
 const ui=read("src/components/workspace/WorkspaceArtifactSave.tsx");
 assert.ok(ui.includes("Confirm private save")&&ui.includes("supabase.auth.getUser()")&&ui.includes("verifyArtifactReceipt"));
 assert.ok(!ui.includes("localStorage")&&!ui.includes("sessionStorage"));
});

test("only exact known snapshot headers are recognized; routes are fixed and not provenance",()=>{
 const note={kind:"note",note_text:prepareWorkspaceArtifact("ai","https://example.com").body};
 assert.deepEqual(identifyWorkspaceArtifact(note),{source:"ai",label:"AI Arsenal",route:"/ai-arsenal/writing"});
 for(const item of [{...note,kind:"link"},{...note,note_text:note.note_text.replace("/ai-arsenal/writing","//evil.example")},{...note,note_text:"prefix "+note.note_text},{...note,note_text:note.note_text.split("\n\n")[0]+"\n\n"}])
  assert.equal(identifyWorkspaceArtifact(item),null);
});
test("catalog filters actual owned snapshots across active and archived projects without exposing note bodies",()=>{
 const archived={...project,id:id(3),name:"Archive",status:"archived"};
 const row=(n,source,p)=>({id:id(n),owner_id:owner,project_id:p.id,title:"Snapshot "+n,kind:"note",note_text:prepareWorkspaceArtifact(source,"Sensitive sample").body,created_at:"2026-11-30T00:00:0"+n+"Z"});
 const items=[row(4,"ai",project),row(5,"education",archived),row(6,"developer",project)];
 const all=workspaceArtifactCatalog([project,archived],items,owner);
 assert.deepEqual(all.counts,{developer:1,ai:1,education:1});
 assert.deepEqual(all.rows.map(r=>r.id),[id(6),id(5),id(4)]);
 assert.equal(workspaceArtifactCatalog([project,archived],items,owner,{status:"archived",query:"archive"}).matching,1);
 assert.equal(workspaceArtifactCatalog([project,archived],items,owner,{source:"ai"}).rows[0].id,id(4));
 assert.ok(!JSON.stringify(all).includes("Sensitive sample"));
 for(const bad of [[...items,items[0]],[{...items[0],owner_id:id(7)}],[{...items[0],project_id:id(7)}]])
  assert.throws(()=>workspaceArtifactCatalog([project,archived],bad,owner));
});
test("catalog pagination is bounded, clamps stale pages and counts only actual snapshots",()=>{
 const items=Array.from({length:22},(_,i)=>({id:"00000000-1111-4111-8111-"+String(i+1).padStart(12,"0"),owner_id:owner,project_id:project.id,title:"Note "+i,kind:"note",note_text:prepareWorkspaceArtifact("developer","Report").body,created_at:"2026-11-30T00:00:00Z"}));
 const page=workspaceArtifactCatalog([project],items,owner,{page:99});
 assert.equal(page.page,2);assert.equal(page.rows.length,2);assert.equal(page.total,22);
 assert.throws(()=>workspaceArtifactCatalog([project],items,owner,{page:-1}));
});
test("library uses owner freshness, fixed source route, and exact saved item navigation",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const ui=read("src/components/workspace/WorkspaceArtifactLibrary.tsx"),workspace=read("src/pages/DigitalWorkspace.tsx");
 assert.ok(ui.includes("account!==owner")&&ui.includes("to={row.route}")&&ui.includes("not verified provenance"));
 assert.ok(!ui.includes("localStorage")&&!ui.includes("sessionStorage"));
 assert.ok(workspace.includes("disabled={busy||loading||!artifactSnapshotFresh}")&&workspace.includes('document.getElementById("workspace-saved-item-"+artifactFocus.itemId)'));
});
