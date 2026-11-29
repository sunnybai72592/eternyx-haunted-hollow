#!/usr/bin/env node
/** Offline package only. No remote connection or migration execution. */
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import path from "node:path";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
export const STAGING_REF="mhodwvypfbxafamkrgsk";
const BASE="scripts/sql/labs-staging-catalog-readonly.sql";
const PRE="scripts/sql/labs-assessment-release-preflight.sql";
const SQL="scripts/sql/labs-http-assessment-candidate.sql";
const POST="scripts/sql/labs-assessment-release-postflight.sql";
const EDGE=Object.freeze([
 "supabase/functions/ctf-range-assessment/index.ts",
 "supabase/functions/_shared/ctf-http-assessment-contract.mjs",
 "supabase/functions/_shared/ctf-range-dormant-rollout.mjs",
 "supabase/functions/_shared/ctf-range-access-contract.mjs",
 "supabase/functions/_shared/user-auth.ts",
 "supabase/functions/_shared/supabase.ts",
]);
const sha=x=>createHash("sha256").update(x).digest("hex");
function require(ok){if(!ok)throw Error("labs_assessment_package_rejected");}
export async function buildPackage(ref,dir=root){
 require(ref===STAGING_REF);
 const paths=[BASE,PRE,SQL,POST,...EDGE,"supabase/config.toml","src/lib/eternyxRangeAssessmentClient.mjs"];
 const sources=Object.fromEntries(await Promise.all(paths.map(async p=>[p,await readFile(path.join(dir,p),"utf8")])));
 const sql=sources[SQL];
 require(sql.startsWith("-- REHEARSAL ONLY.")&&sql.split(/^BEGIN;$/m).length===2&&sql.split(/^COMMIT;$/m).length===2&&sql.trimEnd().endsWith("COMMIT;"));
 const body=sql.slice(sql.indexOf("\nBEGIN;")+8,sql.lastIndexOf("\nCOMMIT;"));
 require(sources[EDGE[2]].includes("export const RANGE_DORMANT_RELEASE = true;")&&
 sources["src/lib/eternyxRangeAssessmentClient.mjs"].includes("export const ASSESSMENT_CLIENT_DORMANT=true;")&&
 sources[EDGE[1]].includes("!rangeActivationPermitted()")&&sources[EDGE[0]].includes("assessmentHandler(authenticateUser")&&
 /\[functions\.ctf-range-assessment\]\s*\nverify_jwt = true(?:\r?\n|$)/.test(sources["supabase/config.toml"]));
 const transaction="-- Reviewed candidate only; target must be verified externally before execution.\nBEGIN;\n"+
  sources[PRE]+"\n"+sources[BASE]+"\n"+body+"\n"+sources[POST]+"\nCOMMIT;\n";
 return {transaction,manifest:{schema:"eternyx.labs.dormant-assessment-package.v1",targetProjectRef:ref,
  sourceFiles:paths.map(p=>({path:p,sha256:sha(sources[p])})),transactionSha256:sha(transaction),
  edge:{slug:"ctf-range-assessment",verifyJwt:true,files:EDGE},databaseObjects:{tables:3,rpcs:3},
  requiresExplicitStagingApproval:true,sourceActivationLocked:true,automaticDeployment:false,
  hostedAcceptanceVerified:false,productionReleaseReady:false}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  require(process.argv.length===4&&["--manifest","--sql"].includes(process.argv[2]));
  const p=await buildPackage(process.argv[3]);
  process.stdout.write(process.argv[2]==="--sql"?p.transaction:JSON.stringify(p.manifest,null,2)+"\n");
 }catch{console.error("labs_assessment_package_rejected");process.exitCode=1;}
}
