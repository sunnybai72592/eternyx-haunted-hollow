import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtemp,cp,appendFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {buildPrivateUpgrade} from "../scripts/labs-private-upgrade-package.mjs";
const ref="mhodwvypfbxafamkrgsk",root=fileURLToPath(new URL("../",import.meta.url));
test("exact guarded single transaction and rollback twin; no deployment or activation",async()=>{
 for(const x of ["wcncuarekaofmfurbtbh","",undefined])await assert.rejects(buildPrivateUpgrade(x));
 const p=await buildPrivateUpgrade(ref);
 assert.equal(p.transaction.match(/^BEGIN;$/gm).length,1);
 assert.equal(p.transaction.match(/^COMMIT;$/gm).length,1);
 assert.equal(p.rollback.match(/^ROLLBACK;$/gm).length,1);
 assert.equal(p.rollback,p.transaction.replace(/COMMIT;\n$/,"ROLLBACK;\n"));
 for(const [data,key] of [[p.transaction,"transactionSha256"],[p.rollback,"rollbackSha256"]])
  assert.equal(p.manifest[key],createHash("sha256").update(data).digest("hex"));
 assert.ok(p.transaction.indexOf("Private upgrade requires quiescent range")<p.transaction.indexOf("CREATE ROLE eternyx_labs_observe_owner"));
 assert.ok(p.transaction.indexOf("Existing LABS rows changed")>p.transaction.indexOf("CREATE TRIGGER labs_runtime_binding"));
 for(const k of ["automaticDeployment","createsLoginCredentials","hostedAcceptanceVerified","productionReleaseReady"])assert.equal(p.manifest[k],false);
 assert.equal(p.manifest.sourceActivationLocked,true);
 assert.equal(p.manifest.managedRoleTransferScoped,true);
 assert.equal((p.transaction.match(/^ALTER FUNCTION eternyx_labs_assessment_private\..+ OWNER TO eternyx_labs_[a-z_]+;$/gm)??[]).length,6);
 assert.ok(p.transaction.indexOf("CREATE OR REPLACE FUNCTION eternyx_labs_assessment_private.record_fenced")<p.transaction.indexOf("ALTER FUNCTION eternyx_labs_assessment_private.record_fenced"));
 assert.ok(p.transaction.indexOf("CREATE TRIGGER labs_runtime_binding")<p.transaction.indexOf("Temporary role transfer permission missing"));
 assert.ok(p.transaction.indexOf("REVOKE CREATE ON SCHEMA eternyx_labs_assessment_private")<p.transaction.indexOf("Temporary schema CREATE remains"));
});
test("unreviewed candidate bytes fail closed",async(t)=>{
 const dir=await mkdtemp(join(tmpdir(),"labs-private-upgrade-"));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const p=await buildPrivateUpgrade(ref);
 for(const f of new Set([...p.manifest.sourceFiles,...p.manifest.baselineSourceFiles].map(x=>x.path))){
  await cp(join(root,f),join(dir,f),{recursive:true});
 }
 await appendFile(join(dir,"scripts/sql/labs-runtime-fenced-access-candidate.sql"),"\n-- changed bytes\n");
 await assert.rejects(buildPrivateUpgrade(ref,dir),/labs_private_upgrade_package_rejected/);
});
