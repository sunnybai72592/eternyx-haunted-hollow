import test from "node:test";
import assert from "node:assert/strict";
import {prepareHostedDeveloperJob,verifyHostedDeveloperJob,reviewHostedDeveloperJob,HOSTED_JOB_LIMITS,HOSTED_JOB_MAX_BYTES} from "../src/lib/developerHostedJob.mjs";
const id="11111111-1111-4111-8111-111111111111";
const project={id:"p",name:"Node",files:[{name:"main.js",content:"import {answer} from './helper.js'; console.log(answer);"},{name:"helper.js",content:"export const answer=42;"},{name:"index.html",content:"PRIVATE_HTML"}]};
test("deterministic job envelope verifies and stays locked",async()=>{
 const raw=await prepareHostedDeveloperJob(project,"main.js",id);
 assert.equal(raw,await prepareHostedDeveloperJob({...project,files:[...project.files].reverse()},"main.js",id));
 const verified=await verifyHostedDeveloperJob(raw);
 assert.deepEqual(verified.files.map(f=>f.name),["helper.js","main.js"]);
 assert.doesNotMatch(raw,/PRIVATE_HTML/);
 const report=await reviewHostedDeveloperJob(raw);
 assert.equal(report.executionAllowed,false);
 assert.equal(report.resourceEnforcementVerified,false);
 assert.equal(report.budgetMicros,0);
 assert.deepEqual(report.requestedLimits,HOSTED_JOB_LIMITS);
 assert.doesNotMatch(JSON.stringify(report),/main\.js|console\.log|11111111/);
});
test("tampered, ambiguous or privilege-expanding requests fail closed",async()=>{
 const raw=await prepareHostedDeveloperJob(project,"main.js",id);
 for(const edit of [p=>{p.request.files[0].content="altered";},p=>{p.request.limits.network="allow-all";},p=>{p.request.owner="forged";},p=>{p.request.files[0].name="../escape.js";},p=>{p.request.limits.wallSeconds=600;}]){
  const p=JSON.parse(raw);edit(p);await assert.rejects(()=>verifyHostedDeveloperJob(JSON.stringify(p)));
 }
 await assert.rejects(()=>verifyHostedDeveloperJob(" "+raw),/Noncanonical/);
 await assert.rejects(()=>verifyHostedDeveloperJob("x".repeat(HOSTED_JOB_MAX_BYTES+1)));
 await assert.rejects(()=>prepareHostedDeveloperJob({...project,files:[...project.files,{name:"package.json",content:"{}"}]},"main.js",id));
 await assert.rejects(()=>prepareHostedDeveloperJob({...project,files:[{name:"main.js",content:"é".repeat(10001)}]},"main.js",id),/UTF-8/);
 await assert.rejects(()=>prepareHostedDeveloperJob(project,"index.html",id));
});
