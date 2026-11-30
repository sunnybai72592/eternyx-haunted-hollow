import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {load} from "js-yaml";
test("LMS browser gate is exact staging recovery with compensating revocation",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const p=read("tests/browser/education_lms_hosted_browser.py"),w=read(".github/workflows/education-lms-hosted-browser.yml");
 assert.match(p,/46503361138/);assert.match(p,/receipt\(False\)/);assert.match(p,/cleanup_needed=True; persist\(\)/);
 assert.match(p,/enrollment\(False\); receipt\(False\)/);assert.match(p,/service_workers="block"/);
 assert.match(p,/guard.guard_request/);assert.doesNotMatch(p,/education_lms_complete|education_lms_create/);
 assert.match(w,/approve_existing_course_browser/);assert.match(w,/acknowledge_final_revocation/);
 assert.match(w,/VITE_EDUCATION_LMS_RPC: "true"/);assert.doesNotMatch(w,/SERVICE_ROLE|DB_PASSWORD/);
});

test("GitHub Actions YAML parses and registers manual dispatch",()=>{
 const w=load(readFileSync(new URL("../.github/workflows/education-lms-hosted-browser.yml",import.meta.url),"utf8"));
 assert.equal(w.name,"Education LMS real desktop and mobile acceptance");
 assert.deepEqual(Object.keys(w.on),["workflow_dispatch"]);
 const inputs=w.on.workflow_dispatch.inputs;
 assert.deepEqual(Object.keys(inputs).sort(),["acknowledge_final_revocation","approve_existing_course_browser"]);
 for(const item of Object.values(inputs)){assert.equal(item.type,"boolean");assert.equal(item.required,true);assert.equal(item.default,false);}
 assert.equal(w.jobs.browser.environment,"rls-staging");
 const step=w.jobs.browser.steps.find(s=>s.name==="Real four-role browser acceptance with exact enrollment compensation");
 assert.equal(step.run.trim(),'"$RUNNER_TEMP/education-browser/bin/python" tests/browser/education_lms_hosted_browser.py');
 assert.equal(step.env.ETERNYX_LMS_BROWSER_APPROVAL,"I_APPROVE_TEMPORARY_EXISTING_LMS_ENROLLMENT");
});
