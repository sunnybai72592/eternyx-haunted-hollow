import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {protectedEducationWorkerEnabled,runProtectedEducationWorker} from "../supabase/functions/_shared/education-protected-worker.mjs";
const id="00000000-0000-4000-8000-000000000031";
test("protected worker is dormant, exact staging only and requires trusted grading",()=>{
 assert.equal(protectedEducationWorkerEnabled(undefined,undefined,undefined),false);
 assert.equal(protectedEducationWorkerEnabled("true","https://mhodwvypfbxafamkrgsk.supabase.co","true"),true);
 assert.throws(()=>protectedEducationWorkerEnabled("true","https://unknown.invalid","true"));
 assert.throws(()=>protectedEducationWorkerEnabled("true","https://mhodwvypfbxafamkrgsk.supabase.co","false"));
});
test("bounded worker uses only approved RPCs and validated grade receipts",async()=>{
 const calls=[];
 const c={rpc:async(name,args)=>{calls.push([name,args]);return {data:name==="education_worker_expire"?1:name==="education_worker_grade_candidates"?[id]:{attempt_id:id,status:"finalized",score:0,max_score:10,pending_manual_review:0}};}};
 assert.deepEqual(await runProtectedEducationWorker(c,1),{success:true,autoSubmittedCount:1,gradeProcessingCount:1,gradedCount:1,manualReviewPendingCount:0,gradingFailureCount:0});
 assert.deepEqual(calls,[["education_worker_expire",{p_limit:1}],["education_worker_grade_candidates",{p_limit:1}],["education_finalize_cbt_grade",{p_attempt_id:id}]]);
 await assert.rejects(runProtectedEducationWorker(c,21));
 await assert.rejects(runProtectedEducationWorker({rpc:async()=>({data:null,error:{}})},1));
});
test("malformed receipts cannot report success; duplicate candidates denied",async()=>{
 const mock=(ids,outcome)=>({rpc:async(name)=>({data:name==="education_worker_expire"?0:name==="education_worker_grade_candidates"?ids:outcome})});
 await assert.rejects(runProtectedEducationWorker(mock([id,id],{}),2));
 const r=await runProtectedEducationWorker(mock([id],{attempt_id:id,status:"finalized",score:11,max_score:10,pending_manual_review:0}),1);
 assert.equal(r.success,false);assert.equal(r.gradingFailureCount,1);
 const p=await runProtectedEducationWorker(mock([id],{attempt_id:id,status:"pending_review",score:null,max_score:null,pending_manual_review:1}),1);
 assert.equal(p.manualReviewPendingCount,1);assert.equal(p.gradedCount,0);
});
test("protected worker route terminates before legacy writes",()=>{
 const s=readFileSync(new URL("../supabase/functions/auto-submit-tests/index.ts",import.meta.url),"utf8");
 assert.ok(s.indexOf("isTrustedServiceRequest(req)")<s.indexOf("return reply(await runProtectedEducationWorker(db))"));
 assert.ok(s.indexOf("return reply(await runProtectedEducationWorker(db))")<s.indexOf('.from("user_attempts")'));
});
