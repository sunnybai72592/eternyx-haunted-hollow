#!/usr/bin/env node
// Explicitly approved ordinary sign-ins only. Never provisions an account,
// modifies an existing password, issues a lab grant or submits an assessment.
import path from "node:path";
import {fileURLToPath} from "node:url";
import {acquireFreshLabsConfig,validateAuthInputs,AUTH_APPROVAL} from "./labs-staging-fresh-auth.mjs";
import {APPROVAL,configFromEnv,run} from "./labs-assessment-hosted-acceptance.mjs";
import {ETERNYX_PRODUCTION_REF} from "./automation-staging-db-readonly.mjs";
import {LABS_STAGING_REF} from "../src/lib/eternyxLabsStagingReadiness.mjs";
export const FRESH_APPROVAL="I_APPROVE_TWO_EXISTING_LABS_SIGNINS_AND_DORMANT_READS";
const fail=code=>{throw Error("labs_assessment_fresh_"+code);};
export function validate(env){
 if(env.ETERNYX_LABS_ASSESSMENT_FRESH_CONSENT!==FRESH_APPROVAL)fail("approval_required");
 const selected={...env,ETERNYX_LABS_AUTH_CONSENT:AUTH_APPROVAL};
 validateAuthInputs(selected);
 return selected;
}
export async function runFresh(env,fetcher=globalThis.fetch,now=()=>Math.floor(Date.now()/1000)){
 const inputs=validate(env);
 // Reuse the existing pinned-target sign-in contract, including JWT
 // issuer, role, subject, expiry and distinct-account checks.
 const fresh=await acquireFreshLabsConfig(inputs,fetcher,now);
 const config=configFromEnv({
  ETERNYX_LABS_STAGING_REF:LABS_STAGING_REF,
  ETERNYX_LABS_PRODUCTION_REF:ETERNYX_PRODUCTION_REF,
  ETERNYX_LABS_STAGING_CONSENT:APPROVAL,
  ETERNYX_LABS_STAGING_PUBLIC_KEY:fresh.publicKey,
  ETERNYX_LABS_STAGING_JWT_A:fresh.tokenA,
  ETERNYX_LABS_STAGING_JWT_B:fresh.tokenB,
 });
 const acceptance=await run(config,fetcher);
 return {schema:"eternyx.labs.dormant-assessment-fresh-auth.v1",ordinaryAuthSessionsCreated:2,
  credentialsPersistedByRunner:false,accountsCreated:0,assessment:acceptance};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  if(process.argv.length!==3||!["--check-config","--run"].includes(process.argv[2]))fail("arguments");
  if(process.argv[2]==="--check-config"){
   validate(process.env);
   console.log("Fresh assessment configuration accepted; zero network requests.");
  }else console.log(JSON.stringify(await runFresh(process.env),null,2));
 }catch(e){
  console.error(/^labs_(auth|staging|assessment_staging|assessment_fresh)_[a-z_]+(?:_http_[0-9]{3})?$/.test(e?.message??"")?e.message:"labs_assessment_fresh_failed");
  process.exitCode=1;
 }
}
