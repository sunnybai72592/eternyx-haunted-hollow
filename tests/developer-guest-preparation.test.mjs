import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtemp,writeFile,chmod,rm,readFile,symlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {validateDeveloperGuestManifest,developerGuestBootPlan,developerSmokeBundleDigest,verifyDeveloperGuestArtifacts} from "../infrastructure/developer/guest-preparation.mjs";
const hash=s=>createHash("sha256").update(s).digest("hex");
const smokeEntries=await Promise.all(["config.json","main.mjs","math.mjs"].map(async name=>({name,content:await readFile(new URL("../infrastructure/developer/guest-smoke/"+name,import.meta.url),"utf8")})));
const manifest={schema:"eternyx-developer-guest-v1",image:"eternyx-developer-node-smoke-v1",architecture:"x64",kernelSha256:hash("synthetic kernel"),rootfsSha256:hash("synthetic rootfs"),smokeBundleSha256:developerSmokeBundleDigest(smokeEntries),guestMemoryMiB:128,vcpus:1,rootfsReadOnly:true,network:"none",snapshotting:"disabled",hostPorts:0,runtime:"node22-esm-fixed-smoke"};
const pin=hash(JSON.stringify(validateDeveloperGuestManifest(manifest)));
test("fixed Node 22 ESM fixture actually runs locally without user code",()=>{
 const result=spawnSync(process.execPath,[fileURLToPath(new URL("../infrastructure/developer/guest-smoke/main.mjs",import.meta.url))],{encoding:"utf8",timeout:3000,maxBuffer:4096,env:{}});
 assert.equal(result.status,0,result.stderr);
 assert.deepEqual(JSON.parse(result.stdout),{schema:"eternyx-developer-fixed-smoke-v1",esm:true,json:true,answer:42});
});
test("dedicated guest plan is nonbooting and rejects widened privileges",()=>{
 const plan=developerGuestBootPlan("11111111-1111-4111-8111-111111111111",manifest);
 assert.equal(plan.bootAllowed,false);assert.equal(plan.networkInterfaces,0);assert.equal(plan.drive.is_read_only,true);
 for(const patch of [{image:"eternyx-http-basics-v1"},{network:"allow"},{rootfsReadOnly:false},{guestMemoryMiB:512},{hostPorts:1},{extra:"x"},{runtime:"arbitrary"}])assert.throws(()=>validateDeveloperGuestManifest({...manifest,...patch}));
 assert.throws(()=>developerGuestBootPlan("../bad",manifest));
});
test("real file hashing, independent pin and tamper refusal; fixture bytes are not boot images",{skip:process.platform!=="linux"},async()=>{
 const directory=await mkdtemp(join(tmpdir(),"eternyx-developer-guest-"));
 const kernel=join(directory,"developer-vmlinux.bin"),rootfs=join(directory,"developer-rootfs.ext4");
 try{
  await writeFile(kernel,"synthetic kernel",{mode:0o400});await writeFile(rootfs,"synthetic rootfs",{mode:0o400});
  const args={directory,manifest,trustedManifestSha256:pin,smokeEntries};
  const report=await verifyDeveloperGuestArtifacts(args);
  assert.equal(report.rootfsPinMatched,true);assert.equal(report.smokeInstalledInRootfsVerified,false);assert.equal(report.imageBootVerified,false);assert.equal(report.executionAllowed,false);
  await assert.rejects(()=>verifyDeveloperGuestArtifacts({...args,trustedManifestSha256:"0".repeat(64)}),/trusted pin/);
  await assert.rejects(()=>verifyDeveloperGuestArtifacts({...args,smokeEntries:smokeEntries.map(e=>e.name==="main.mjs"?{...e,content:"changed"}:e)}),/smoke bundle pin/);
  await chmod(rootfs,0o600);await assert.rejects(()=>verifyDeveloperGuestArtifacts(args),/immutable/);
  await writeFile(rootfs,"tampered");await chmod(rootfs,0o400);await assert.rejects(()=>verifyDeveloperGuestArtifacts(args),/pin or identity/);
  await rm(rootfs);await symlink(kernel,rootfs);await assert.rejects(()=>verifyDeveloperGuestArtifacts(args),/immutable/);
 }finally{await rm(directory,{recursive:true,force:true});}
});
