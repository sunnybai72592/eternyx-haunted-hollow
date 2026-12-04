import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {buildIngressPrivilegeAudit} from "../scripts/labs-ingress-privilege-audit.mjs";
import {STAGING_REF} from "../scripts/labs-assessment-staging-package.mjs";
test("audit package is source-pinned, read only, staging-only and non-authorizing",async()=>{
 const p=await buildIngressPrivilegeAudit(STAGING_REF);
 assert.equal(p.manifest.readOnly,true);
 assert.equal(p.manifest.automaticConnection,false);
 assert.equal(p.manifest.activationAuthorized,false);
 assert.equal(p.manifest.createsCredentials,false);
 assert.match(p.manifest.sha256,/^[a-f0-9]{64}$/);
 assert.match(p.sql,/BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;/);
 assert.match(p.sql,/ROLLBACK;\s*$/);
 for(const ref of ["production","",null])await assert.rejects(buildIngressPrivilegeAudit(ref));
 const dir=await mkdtemp(path.join(tmpdir(),"labs-audit-"));
 try{
  await mkdir(path.join(dir,"scripts/sql"),{recursive:true});
  await writeFile(path.join(dir,p.manifest.source),p.sql+"\nSELECT 1;\n");
  await assert.rejects(buildIngressPrivilegeAudit(STAGING_REF,dir),/source mismatch/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
