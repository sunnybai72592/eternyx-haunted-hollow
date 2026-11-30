import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CASES,RECOVERY_CASES,RECOVERY_TITLE,conflict} from "../scripts/staging/educationHostedLms.mjs";
test("only the exact non-retryable 409 contract passes",()=>{
 const r={status:409,error:{code:"PT409",message:"Draft revision conflict"}};
 assert.equal(conflict(r),true);
 for(const bad of [{...r,status:500},{...r,error:{...r.error,code:"40001"}},{...r,error:{...r.error,message:"other"}},{status:409},null])assert.equal(conflict(bad),false);
});
test("recovery does not claim original create/edit gates and pins one existing course",()=>{
 assert.equal(RECOVERY_TITLE,"ETERNYX synthetic LMS acceptance / 46503361138");
 assert.deepEqual(RECOVERY_CASES,[...CASES.slice(0,2),"recover_exact_revision_two",...CASES.slice(8)]);
 assert.ok(!RECOVERY_CASES.includes("create_private_course"));
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const s=read("scripts/staging/educationHostedLms.mjs"),w=read(".github/workflows/education-hosted-lms-recovery.yml"),sql=read("scripts/sql/staging-education-lms-http-conflict.sql");
 assert.equal((sql.match(/ERRCODE='PT409'/g)||[]).length,2);
 assert.doesNotMatch(sql,/ERRCODE='40001'/);
 assert.match(s,/x.revision===2/);assert.match(s,/matches.length===1/);
 assert.match(w,/approve_existing_course_recovery/);assert.match(w,/acknowledge_no_duplicate_course/);
 assert.doesNotMatch(w,/SERVICE_ROLE|DB_PASSWORD/);
});
