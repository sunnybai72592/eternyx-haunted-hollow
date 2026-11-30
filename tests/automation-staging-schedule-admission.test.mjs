import test from "node:test";
import assert from "node:assert/strict";
import {validateScheduleConsent,checkScheduleList,scheduleTransport,runScheduleAdmission} from "../scripts/automation-staging-schedule-admission.mjs";
const env={ETERNYX_AUTOMATION_STAGING_REF:"mhodwvypfbxafamkrgsk",ETERNYX_AUTOMATION_PRODUCTION_REF:"wcncuarekaofmfurbtbh",ETERNYX_AUTOMATION_TWO_OWNER_MODE:"ONE_TEMPORARY_WORKFLOW",ETERNYX_AUTOMATION_TWO_OWNER_REVIEW:"STAGING_TEST_ACCOUNTS_REVIEWED",ETERNYX_AUTOMATION_TWO_OWNER_WRITE_CONSENT:"I_AUTHORIZE_ONE_ISOLATED_STAGING_RUN",ETERNYX_AUTOMATION_SCHEDULE_CONSENT:"I_APPROVE_ONE_DISABLED_STAGING_SCHEDULE"};
const uuid="11111111-1111-4111-8111-111111111111",wid="22222222-2222-4222-8222-222222222222";
const sample=()=>({source:"authenticated_server",schedulerEnabled:false,encryptionConfigured:true,workerConfigured:true,scheduledOutputRetentionDays:7,schedules:[{id:uuid,workflow_id:wid,enabled:false,revision:1,interval_minutes:60}]});
test("schedule consent is isolated and explicit before any network call",async()=>{
 validateScheduleConsent(env);
 for(const patch of [{ETERNYX_AUTOMATION_SCHEDULE_CONSENT:"NOT_APPROVED"},{ETERNYX_AUTOMATION_STAGING_REF:env.ETERNYX_AUTOMATION_PRODUCTION_REF},{ETERNYX_AUTOMATION_TWO_OWNER_MODE:"INSPECT_ONLY"}]){
 let called=false;await assert.rejects(runScheduleAdmission({...env,...patch},{fetcher:()=>{called=true;throw Error("network");}}),/consent/);assert.equal(called,false);}
});
test("disabled scheduler and configured secrets are mandatory",()=>{
 assert.equal(checkScheduleList(sample()).length,1);
 for(const patch of [{schedulerEnabled:true},{encryptionConfigured:false},{workerConfigured:false},{scheduledOutputRetentionDays:30}])assert.throws(()=>checkScheduleList({...sample(),...patch}),/configuration/);
});
test("reject leaked ciphertext, active schedule, duplicate ids and invalid revision",()=>{
 for(const patch of [{input_ciphertext:"secret"},{lease_token:uuid},{enabled:true},{revision:0}]){
 const data=sample();Object.assign(data.schedules[0],patch);assert.throws(()=>checkScheduleList(data),/private_schedule_record/);}
 const data=sample();data.schedules.push({...data.schedules[0]});assert.throws(()=>checkScheduleList(data),/private_schedule_record/);
});
test("schedule transport sends only exact staging endpoint and expected authorization",async()=>{
 const call=scheduleTransport("test-key",async(url,opts)=>{
 assert.equal(url,"https://mhodwvypfbxafamkrgsk.supabase.co/functions/v1/automation-schedule-control");
 assert.equal(opts.redirect,"error");assert.equal(opts.headers.Authorization,"Bearer test-jwt");
 assert.deepEqual(JSON.parse(opts.body),{action:"list"});
 return new Response(JSON.stringify(sample()),{status:200});});
 assert.equal((await call("test-jwt",{action:"list"})).schedulerEnabled,false);
});
test("unexpected status and unsupported body reject without leaking returned text",async()=>{
 let calls=0;const call=scheduleTransport("test-key",async()=>{calls++;return new Response("private data",{status:503});});
 await assert.rejects(call("test-jwt",{action:"delete",scheduleId:uuid},404),/unexpected_http_503/);
 await assert.rejects(call("test-jwt",{action:"arbitrary"}),/request/);assert.equal(calls,1);
});
