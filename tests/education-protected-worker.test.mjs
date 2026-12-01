import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {protectedEducationWorkerEnabled,runProtectedEducationWorker} from "../supabase/functions/_shared/education-protected-worker.mjs";
test("protected worker is dormant, exact staging only and requires trusted grading",()=>{
 assert.equal(protectedEducationWorkerEnabled(undefined,undefined,undefined),false);
 assert.equal(protectedEducationWorkerEnabled("true","https://mhodwvypfbxafamkrgsk.supabase.co","true"),true);
 assert.throws(()=>protectedEducationWorkerEnabled("true","https://unknown.invalid","true"));
 assert.throws(()=>protectedEducationWorkerEnabled("true","https://mhodwvypfbxafamkrgsk.supabase.co","false"));
});
test("bounded worker uses only two approved RPCs and validates aggregate receipts",async()=>{
 const calls=[];
 const c={rpc:async(name,args)=>{calls.push([name,args]);return {data:name==="education_worker_expire"?1:{processed:1,graded:1,pending:0,failed:0,quarantined:0}};}};
 assert.deepEqual(await runProtectedEducationWorker(c,1),{success:true,autoSubmittedCount:1,gradeProcessingCount:1,gradedCount:1,manualReviewPendingCount:0,gradingFailureCount:0,newlyQuarantinedCount:0});
 assert.deepEqual(calls,[["education_worker_expire",{p_limit:1}],["education_worker_grade_batch",{p_limit:1}]]);
 await assert.rejects(runProtectedEducationWorker(c,21));
 await assert.rejects(runProtectedEducationWorker({rpc:async()=>({data:null,error:{}})},1));
});
test("malformed aggregate receipts fail closed; failures and pending never count as grades",async()=>{
 const mock=outcome=>({rpc:async(name)=>({data:name==="education_worker_expire"?0:outcome})});
 const good={processed:1,graded:1,pending:0,failed:0,quarantined:0};
 for(const bad of [null,[],{...good,graded:2},{...good,processed:0},{...good,quarantined:1},{...good,private_id:"unexpected"},{...good,graded:"1"},{...good,pending:-1}])
  await assert.rejects(runProtectedEducationWorker(mock(bad),1));
 const r=await runProtectedEducationWorker(mock({processed:1,graded:0,pending:0,failed:1,quarantined:1}),1);
 assert.equal(r.success,false);assert.equal(r.gradingFailureCount,1);assert.equal(r.newlyQuarantinedCount,1);
 const p=await runProtectedEducationWorker(mock({processed:1,graded:0,pending:1,failed:0,quarantined:0}),1);
 assert.equal(p.manualReviewPendingCount,1);assert.equal(p.gradedCount,0);
});
test("protected worker route terminates before legacy writes",()=>{
 const s=readFileSync(new URL("../supabase/functions/auto-submit-tests/index.ts",import.meta.url),"utf8");
 assert.ok(s.indexOf("isTrustedServiceRequest(req)")<s.indexOf("return reply(await runProtectedEducationWorker(db))"));
 assert.ok(s.indexOf("return reply(await runProtectedEducationWorker(db))")<s.indexOf('.from("user_attempts")'));
});
