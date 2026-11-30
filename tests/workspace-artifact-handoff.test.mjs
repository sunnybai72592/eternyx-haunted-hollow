import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {prepareWorkspaceArtifact,verifyArtifactProjects,workspaceArtifactNotePayload,verifyArtifactReceipt} from "../src/lib/workspaceArtifactHandoff.mjs";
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
