import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {buildTriggerAclRehearsal} from "../scripts/labs-trigger-acl-rehearsal.mjs";
import {STAGING_REF} from "../scripts/labs-assessment-staging-package.mjs";
test("three-function package is pinned, staging-only and rollback-only",async()=>{
 const p=await buildTriggerAclRehearsal(STAGING_REF);
 assert.equal(p.manifest.rollbackOnly,true);
 assert.equal(p.manifest.targetedFunctionCount,3);
 assert.equal(p.manifest.permanentChangeAuthorized,false);
 assert.equal(p.manifest.automaticConnection,false);
 assert.match(p.sql,/ROLLBACK;\s*$/);
 assert.doesNotMatch(p.sql,/\bCOMMIT\s*;/i);
 await assert.rejects(buildTriggerAclRehearsal("production"));
 const dir=await mkdtemp(path.join(tmpdir(),"labs-acl-"));
 try{
  await mkdir(path.join(dir,"scripts/sql"),{recursive:true});
  await writeFile(path.join(dir,p.manifest.source),p.sql.replace("ROLLBACK;","COMMIT;"));
  await assert.rejects(buildTriggerAclRehearsal(STAGING_REF,dir),/source mismatch/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
