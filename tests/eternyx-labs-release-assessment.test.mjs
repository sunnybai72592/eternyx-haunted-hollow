import test from "node:test";
import assert from "node:assert/strict";
import {readFile,mkdtemp,cp,appendFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {assessLabsRelease,validateHistoricalObservation,validateFullDeploymentObservation} from "../scripts/labs-release-assessment.mjs";
const root=fileURLToPath(new URL("../",import.meta.url));
const load=async name=>JSON.parse(await readFile(join(root,"docs/examples",name),"utf8"));
test("historical assessment detects exact candidate delta; separate candidate matches all nineteen pins",async()=>{
 const r=await assessLabsRelease();
 assert.deepEqual(r.gates[0],{id:"reviewed-source",status:"drifted",matchedFiles:14,totalFiles:19});
 assert.equal(r.sourceDriftDetected,true);
 assert.equal(r.sourceCandidate.status,"matched");assert.equal(r.sourceCandidate.matchedFiles,19);
 assert.equal(r.sourceCandidate.totalFiles,19);
 assert.deepEqual(r.sourceCandidate.actualHistoricalDriftPaths,[
   "supabase/functions/_shared/ctf-range-access-contract.mjs",
   "supabase/functions/ctf-range-access-check/index.ts",
   "supabase/functions/ctf-range-access/index.ts",
   "supabase/functions/ctf-range-control/index.ts",
   "supabase/functions/ctf-verified/index.ts"]);
 assert.deepEqual(r.sourceCandidate.expectedHistoricalDriftPaths,r.sourceCandidate.actualHistoricalDriftPaths);
 assert.equal(r.sourceCandidate.remoteDeploymentVerified,false);assert.equal(r.sourceCandidate.releaseAuthorized,false);
 assert.equal(r.liveChecksPerformed,false);assert.equal(r.remoteDeploymentCurrent,false);
 assert.equal(r.deployedBundleCryptographicallyVerified,false);
 assert.equal(r.releaseAuthorized,false);assert.equal(r.productionReady,false);
 assert.deepEqual(r.gates.find(x=>x.id==="staging-edge-inventory").missingFunctions,[]);
 assert.equal(r.gates.filter(x=>x.status==="unverified").length,6);
});
test("production reference, incomplete mapping, privileged JWT drift and overclaims fail closed",async()=>{
 const d=await load("labs-staging-deployment-observation.json"),o=await load("labs-release-observation.json");
 for(const mutate of [
 x=>x.projectRef="wcncuarekaofmfurbtbh",x=>x.releaseAuthorized=true,
 x=>x.physicalHardwareVerified=true,x=>x.authenticatedAcceptanceVerified=true,
 x=>x.migrationVersions.pop(),x=>x.activeLabsFunctions[0].verifyJwt=false,
 x=>x.reviewedLocalBundleBlobs[0].path="../../secret",x=>x.spendDisabled=false,
 ]){const x=structuredClone(o);mutate(x);assert.throws(()=>validateHistoricalObservation(x,d));}
});
test("changed transitive source is detected without claiming deployment drift",async(t)=>{
 const dir=await mkdtemp(join(tmpdir(),"labs-release-"));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 for(const p of ["supabase/migrations","supabase/functions","supabase/config.toml","src/lib/eternyxVerifiedCtf.mjs","docs/examples/labs-release-observation.json","docs/examples/labs-staging-deployment-observation.json","docs/examples/labs-full-staging-deployment-observation.json"])
   await cp(join(root,p),join(dir,p),{recursive:true});
 await appendFile(join(dir,"supabase/functions/_shared/user-auth.ts"),"\n// changed source\n");
 const r=await assessLabsRelease({root:dir});
 assert.equal(r.sourceDriftDetected,true);assert.equal(r.gates[0].matchedFiles,13);
 assert.equal(r.sourceCandidate.status,"drifted");assert.equal(r.sourceCandidate.matchedFiles,18);
 assert.equal(r.remoteDeploymentCurrent,false);assert.equal(r.productionReady,false);
 // A second unexpected edit, even in an expected candidate path, is denied.
 await appendFile(join(dir,"supabase/functions/_shared/ctf-range-access-contract.mjs"),"\n// unpinned candidate bytes\n");
 const changed=await assessLabsRelease({root:dir});
 assert.equal(changed.sourceCandidate.status,"drifted");
 assert.equal(changed.sourceCandidate.matchedFiles,17);
 assert.equal(changed.sourceDriftDetected,true);
});

test("strict deployment comparison fails while the explicit offline candidate mode passes",()=>{
 const script=join(root,"scripts/labs-release-assessment.mjs");
 for(const [args,status] of [[[],1],[["--check-source-candidate"],0]]){
  const result=spawnSync(process.execPath,[script,...args],{cwd:root,encoding:"utf8",timeout:15000});
  assert.ifError(result.error);assert.equal(result.status,status,result.stderr);
  const report=JSON.parse(result.stdout);
  assert.equal(report.sourceDriftDetected,true);assert.equal(report.sourceCandidate.status,"matched");
  assert.equal(report.remoteDeploymentCurrent,false);assert.equal(report.releaseAuthorized,false);
 }
 const invalid=spawnSync(process.execPath,[script,"--ignore-drift"],{cwd:root,encoding:"utf8",timeout:15000});
 assert.equal(invalid.status,1);
});

test("full deployment observation rejects forged inventory, changed lock claims and release claims",async()=>{
 const o=await load("labs-full-staging-deployment-observation.json");
 assert.equal(validateFullDeploymentObservation(o),true);
 for(const mutate of [
  x=>x.functions.pop(),x=>x.functions[0].bundleSha256="a".repeat(64),
  x=>x.functions[3].verifyJwt=true,x=>x.dormantLockReadback=false,
  x=>x.liveHttpAcceptanceVerified=true,x=>x.releaseAuthorized=true,
  x=>x.additionalLocalSourcePins[0].path="../../secret",x=>x.accessGrants=1,
 ]){
  const altered=structuredClone(o);mutate(altered);
  assert.throws(()=>validateFullDeploymentObservation(altered));
 }
 const r=await assessLabsRelease();
 assert.equal(r.gates.find(g=>g.id==="staging-edge-inventory").active,5);
 assert.equal(r.gates.find(g=>g.id==="dormant-bundle-source-readback").matchedFileCopies,15);
 assert.equal(r.gates.find(g=>g.id==="live-dormant-http").status,"unverified");
 assert.equal(r.liveChecksPerformed,false);
});
