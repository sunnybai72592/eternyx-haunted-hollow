import test from "node:test";
import assert from "node:assert/strict";
import {buildPackage,STAGING_REF} from "../scripts/labs-assessment-staging-package.mjs";
import {createHash} from "node:crypto";
test("reject any other project and absent target",async()=>{
 for(const ref of ["wcncuarekaofmfurbtbh","",undefined])await assert.rejects(buildPackage(ref));
});
test("one atomic guarded transaction, no activation or deployment",async()=>{
 const p=await buildPackage(STAGING_REF);
 assert.equal(p.manifest.sourceActivationLocked,true);
 assert.equal(p.manifest.automaticDeployment,false);
 assert.equal(p.manifest.requiresExplicitStagingApproval,true);
 assert.equal(p.manifest.edge.verifyJwt,true);
 assert.equal(p.manifest.transactionSha256,createHash("sha256").update(p.transaction).digest("hex"));
 assert.equal(p.transaction.match(/^BEGIN;$/gm).length,1);
 assert.equal(p.transaction.match(/^COMMIT;$/gm).length,1);
 assert.ok(p.transaction.indexOf("LABS release requires quiescent range")<p.transaction.indexOf("CREATE TABLE public.ctf_http_assessment_policy"));
 assert.ok(p.transaction.indexOf("Assessment policy activation privilege drift")>p.transaction.indexOf("CREATE TABLE public.ctf_http_assessment_policy"));
 assert.match(p.transaction,/enabled boolean NOT NULL DEFAULT false/);
});
