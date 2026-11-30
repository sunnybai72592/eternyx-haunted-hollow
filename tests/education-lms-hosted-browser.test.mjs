import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("LMS browser gate is exact staging recovery with compensating revocation",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const p=read("tests/browser/education_lms_hosted_browser.py"),w=read(".github/workflows/education-lms-hosted-browser.yml");
 assert.match(p,/46503361138/);assert.match(p,/receipt\(False\)/);assert.match(p,/cleanup_needed=True; persist\(\)/);
 assert.match(p,/enrollment\(False\); receipt\(False\)/);assert.match(p,/service_workers="block"/);
 assert.match(p,/guard.guard_request/);assert.doesNotMatch(p,/education_lms_complete|education_lms_create/);
 assert.match(w,/approve_existing_course_browser/);assert.match(w,/acknowledge_final_revocation/);
 assert.match(w,/VITE_EDUCATION_LMS_RPC: "true"/);assert.doesNotMatch(w,/SERVICE_ROLE|DB_PASSWORD/);
});
