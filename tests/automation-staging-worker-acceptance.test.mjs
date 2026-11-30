import test from "node:test";
import assert from "node:assert/strict";
import {validateWorkerConsent,verifyWorkerReceipt,tickOnce,runWorkerAcceptance} from "../scripts/automation-staging-worker-acceptance.mjs";
const env={ETERNYX_AUTOMATION_STAGING_REF:"mhodwvypfbxafamkrgsk",ETERNYX_AUTOMATION_PRODUCTION_REF:"wcncuarekaofmfurbtbh",ETERNYX_AUTOMATION_TWO_OWNER_MODE:"ONE_TEMPORARY_WORKFLOW",ETERNYX_AUTOMATION_TWO_OWNER_REVIEW:"STAGING_TEST_ACCOUNTS_REVIEWED",ETERNYX_AUTOMATION_TWO_OWNER_WRITE_CONSENT:"I_AUTHORIZE_ONE_ISOLATED_STAGING_RUN",ETERNYX_AUTOMATION_WORKER_CONSENT:"I_APPROVE_ONE_SUPERVISED_STAGING_WORKER_RUN",ETERNYX_AUTOMATION_STAGING_OWNER_A_EMAIL:"automation-test-a@example.com",ETERNYX_AUTOMATION_STAGING_OWNER_B_EMAIL:"automation-test-b@example.com",ETERNYX_AUTOMATION_LOCAL_WORKER_KEY:"a".repeat(64)};
const receipt=processed=>({source:"trusted_scheduler_worker",acceptanceMode:true,schedulerEnabled:false,processed,failed:0,deferred:0,leaseRecoveryUnconfirmed:0});
test("supervised worker consent binds exact staging accounts and trusted key format",async()=>{
 validateWorkerConsent(env);
 for(const patch of [{ETERNYX_AUTOMATION_STAGING_REF:env.ETERNYX_AUTOMATION_PRODUCTION_REF},{ETERNYX_AUTOMATION_WORKER_CONSENT:"NOT_APPROVED"},{ETERNYX_AUTOMATION_LOCAL_WORKER_KEY:"wrong"},{ETERNYX_AUTOMATION_STAGING_OWNER_A_EMAIL:env.ETERNYX_AUTOMATION_STAGING_OWNER_B_EMAIL}]){
 let called=false;await assert.rejects(runWorkerAcceptance({...env,...patch},{fetcher:()=>{called=true;throw Error("unexpected");}}),/consent_or_configuration/);assert.equal(called,false);}
});
test("supervised worker requires an operator callback before network",async()=>{
 let called=false;await assert.rejects(runWorkerAcceptance(env,{fetcher:()=>{called=true;throw Error("unexpected");}}),/operator_required/);assert.equal(called,false);
});
test("strict receipt denies incorrect processing or any global scheduler activation",()=>{
 verifyWorkerReceipt(receipt(1),1);verifyWorkerReceipt(receipt(0),0);
 for(const patch of [{processed:2},{schedulerEnabled:true},{failed:1},{deferred:1},{leaseRecoveryUnconfirmed:1},{acceptanceMode:false}])assert.throws(()=>verifyWorkerReceipt({...receipt(1),...patch},1),/worker_receipt/);
});
test("worker request uses exact staging endpoint and never sends account JWT or API key",async()=>{
 const key=env.ETERNYX_AUTOMATION_LOCAL_WORKER_KEY;
 const got=await tickOnce(key,{fetcher:async(url,o)=>{
 assert.equal(url,"https://mhodwvypfbxafamkrgsk.supabase.co/functions/v1/automation-scheduler-worker");
 assert.equal(o.redirect,"error");assert.equal(o.headers["x-eternyx-scheduler-key"],key);
 assert.equal(o.headers.Authorization,undefined);assert.equal(o.headers.apikey,undefined);
 assert.deepEqual(JSON.parse(o.body),{action:"acceptance_tick"});return new Response(JSON.stringify(receipt(1)));
 }});
 verifyWorkerReceipt(got,1);
});
test("missing credential denial and unexpected HTTP failures are sanitized",async()=>{
 await tickOnce(undefined,{denied:true,fetcher:async(_,o)=>{assert.equal(o.headers["x-eternyx-scheduler-key"],undefined);return new Response("private",{status:401});}});
 await assert.rejects(tickOnce(env.ETERNYX_AUTOMATION_LOCAL_WORKER_KEY,{fetcher:async()=>new Response("private",{status:503})}),/worker_http_503/);
});
