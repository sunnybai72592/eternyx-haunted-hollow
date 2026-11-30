import test from "node:test";
import assert from "node:assert/strict";
import {educationDbEndpoint,educationDbFailure} from "../scripts/staging/educationDbEndpoint.mjs";
import {readFileSync} from "node:fs";
const ref="mhodwvypfbxafamkrgsk",host="aws-0-us-east-1.pooler.supabase.com";
test("optional session pooler preserves exact project username; direct path unchanged",()=>{
 assert.deepEqual(educationDbEndpoint(ref),{projectRef:ref,host:"db."+ref+".supabase.co",user:"postgres"});
 assert.deepEqual(educationDbEndpoint(ref,host),{projectRef:ref,host,user:"postgres."+ref});
 for(const bad of ["https://"+host,host+":6543",host+".example.com","other.example.com","postgres://secret@"+host])assert.throws(()=>educationDbEndpoint(ref,bad));
});
test("connection errors are classified without leaking raw output",()=>{
 for(const [msg,expected] of [["password authentication failed for user secret","database_authentication_failed"],["Network is unreachable","database_network_unreachable"],["Tenant or user not found","pooler_tenant_not_found"]])assert.equal(educationDbFailure({stderr:msg}),expected);
 assert.equal(educationDbFailure({error:{code:"ENOENT"}}),"psql_not_installed");
 assert.equal(educationDbFailure({error:{code:"ETIMEDOUT"}}),"connection_timeout");
 assert.equal(educationDbFailure({stderr:"private answer or password"}),"database_command_failed");
});
test("all three hosted read gates use the selected endpoint and exact tenant username",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const discovery=read("scripts/staging/educationStagingFixtureDiscovery.mjs");
 assert.match(discovery,/educationDbEndpoint\(STAGING_REF,env\.ETERNYX_EDU_STAGING_POOLER_HOST\)/);
 assert.match(discovery,/"-U",config.PGUSER/);
 for(const p of ["educationHostedDbMetadata.mjs","educationJourneyFixturePreflight.mjs"]){
  const s=read("scripts/staging/"+p);assert.match(s,/"-U",c.user/);assert.match(s,/PGUSER:c.user/);
 }
 assert.match(read(".github/workflows/education-hosted-release-readiness.yml"),/ETERNYX_EDU_STAGING_POOLER_HOST: \$\{\{ vars\.ETERNYX_EDU_STAGING_POOLER_HOST \}\}/);
});
