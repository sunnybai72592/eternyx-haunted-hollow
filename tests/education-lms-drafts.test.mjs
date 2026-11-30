import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateDraftReceipt,validateNextRevision} from "../src/lib/educationLmsContract.mjs";
const id="10000000-0000-4000-8000-000000000001";
const row={id,title:"Test draft",description:"",lessons:[{title:"One",body:"Read",minutes:5}],state:"draft",revision:2};
test("draft recovery and revision receipt strictness",()=>{
 assert.equal(validateDraftReceipt(row,id).revision,2);
 assert.equal(validateDraftReceipt({...row,state:"rejected"},id).state,"rejected");
 for(const bad of [{...row,state:"published"},{...row,state:"pending"},{...row,revision:0},{...row,revision:1.5},{...row,teacher_id:id}])assert.throws(()=>validateDraftReceipt(bad,id));
 assert.throws(()=>validateDraftReceipt(row,"10000000-0000-4000-8000-000000000002"));
 assert.equal(validateNextRevision(3,2),3);
 assert.throws(()=>validateNextRevision(4,2));
});
test("explicit revision writes, protected account and no unsaved publication",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const api=read("src/lib/educationLmsRpc.ts"),ui=read("src/pages/EducationLms.tsx"),sql=read("scripts/sql/staging-education-lms-drafts.sql");
 assert.match(api,/education_lms_request_revision/);assert.match(api,/p_revision:revisionSchema.parse/);
 assert.match(ui,/editing&&!dirty&&owned.isSuccess/);assert.match(ui,/editing.id,editing.revision/);
 assert.match(ui,/row.state==="draft"\?\{/);assert.match(ui,/Discard unsaved editor changes/);
 assert.match(sql,/FOR UPDATE/);assert.match(sql,/state='draft'/);assert.match(sql,/REVOKE EXECUTE ON FUNCTION public.education_lms_request\(uuid\)/);
});
