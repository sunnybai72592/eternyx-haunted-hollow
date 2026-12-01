#!/usr/bin/env node
/** Exact offline staging candidate; no remote connection or deploy action. */
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {buildPackage,STAGING_REF} from "./labs-assessment-staging-package.mjs";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const CANDIDATES=Object.freeze({
 "scripts/sql/labs-fenced-observation-candidate.sql":"81413d75d33e2c547446371a2677273c1bac1ead",
 "scripts/sql/labs-assessment-roles-candidate.sql":"cf97e12403392fe1ba9f24022e074733df25b888",
 "scripts/sql/labs-observation-challenge-candidate.sql":"c01e6e9b8dfc01617fa1de2bee3999662b121b34",
 "scripts/sql/labs-runtime-fenced-access-candidate.sql":"f02258af3ca70a6abc6842008ca38106b50c2042",
});
const PRE="scripts/sql/labs-private-upgrade-preflight.sql",POST="scripts/sql/labs-private-upgrade-postflight.sql";
const TRANSFER="scripts/sql/labs-private-upgrade-owner-transfer.sql";
const BASE="scripts/sql/labs-staging-catalog-readonly.sql",INSTALLED="scripts/sql/labs-assessment-release-postflight.sql";
const digest=x=>createHash("sha256").update(x).digest("hex");
const blob=x=>createHash("sha1").update("blob "+Buffer.byteLength(x)+"\0").update(x).digest("hex");
function require(ok){if(!ok)throw Error("labs_private_upgrade_package_rejected");}
export async function buildPrivateUpgrade(ref,dir=ROOT){
 require(ref===STAGING_REF);
 // Reuse the existing source lock and assessment bundle inventory checks.
 const baseline=await buildPackage(ref,dir);
 const files=[PRE,BASE,INSTALLED,...Object.keys(CANDIDATES),TRANSFER,POST];
 const sources=Object.fromEntries(await Promise.all(files.map(async p=>[p,await readFile(path.join(dir,p),"utf8")])));
 const ownership=[];
 const bodies=Object.entries(CANDIDATES).map(([p,pin])=>{
  const s=sources[p];require(blob(s)===pin&&s.startsWith("-- REHEARSAL ONLY")&&s.split(/^BEGIN;$/m).length===2&&s.split(/^COMMIT;$/m).length===2&&s.trimEnd().endsWith("COMMIT;"));
  // Preserve exact pinned source bytes; defer only six owner transfers.
  return s.slice(s.indexOf("\nBEGIN;")+8,s.lastIndexOf("\nCOMMIT;")).replace(/^ALTER FUNCTION eternyx_labs_assessment_private\.[^\n]+ OWNER TO eternyx_labs_[a-z_]+;$/gm,line=>{ownership.push(line);return "";});
 });
 const deferred=sources[TRANSFER].match(/^ALTER FUNCTION eternyx_labs_assessment_private\.[^\n]+ OWNER TO eternyx_labs_[a-z_]+;$/gm)??[];
 require(ownership.length===6&&deferred.length===6&&ownership.every((line,i)=>line===deferred[i]));
 const body=["-- Staging-only candidate; externally verify target and explicit approval.", "BEGIN;",sources[PRE],sources[BASE],sources[INSTALLED],...bodies,sources[TRANSFER],sources[BASE],sources[POST]].join("\n")+"\n";
 const transaction=body+"COMMIT;\n",rollback=body+"ROLLBACK;\n";
 return {transaction,rollback,manifest:{schema:"eternyx.labs.private-upgrade-package.v1",targetProjectRef:ref,
  sourceFiles:files.map(p=>({path:p,sha256:digest(sources[p])})),baselineSourceFiles:baseline.manifest.sourceFiles,
  transactionSha256:digest(transaction),rollbackSha256:digest(rollback),privateRoles:7,privateFunctions:6,managedRoleTransferScoped:true,
  requiresExistingDormantAssessment:true,requiresExplicitStagingApproval:true,sourceActivationLocked:true,
  automaticDeployment:false,createsLoginCredentials:false,remoteSchemaExposureVerified:false,
  hostedAcceptanceVerified:false,productionReleaseReady:false}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const mode=process.argv[2];require(process.argv.length===4&&["--manifest","--sql","--rollback-sql"].includes(mode));
  const p=await buildPrivateUpgrade(process.argv[3]);
  process.stdout.write(mode==="--sql"?p.transaction:mode==="--rollback-sql"?p.rollback:JSON.stringify(p.manifest,null,2)+"\n");
 }catch{console.error("labs_private_upgrade_package_rejected");process.exitCode=1;}
}
