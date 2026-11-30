import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CASES,config} from "../scripts/staging/educationHostedLms.mjs";
test("hosted LMS requires explicit first-run staging authorization",()=>{
 assert.throws(()=>config({}));assert.equal(CASES.length,26);assert.equal(new Set(CASES).size,26);
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const s=read("scripts/staging/educationHostedLms.mjs"),w=read(".github/workflows/education-hosted-lms.yml");
 assert.match(s,/mhodwvypfbxafamkrgsk/);assert.match(s,/startsWith\("ETERNYX synthetic LMS acceptance \/ "/);
 assert.match(s,/writes=true;persist\(report\(\)\)/);
 assert.match(s,/final_revoke_and_retained_receipt/);assert.match(s,/fresh_session_persistent_progress/);
 assert.match(w,/approve_synthetic_lms/);assert.match(w,/acknowledge_persistent_course/);
 assert.doesNotMatch(w,/SERVICE_ROLE|DB_PASSWORD/);
});
