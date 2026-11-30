// Staging-only real schedule admission. Never enables the global scheduler,
// invokes a worker, registers cron, reads a worker key or calls an external provider.
import {randomUUID} from "node:crypto";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {freshStageSignIn} from "./automation-staging-fresh-auth.mjs";
import {createTransport,validateConfiguration,runAcceptance} from "./automation-staging-acceptance.mjs";
import {getWorkflowPreset} from "../src/lib/automationWorkflow.mjs";
import {parseScheduleControlRequest} from "../supabase/functions/_shared/automation-schedule-contract.mjs";
const STAGE="mhodwvypfbxafamkrgsk",PROD="wcncuarekaofmfurbtbh";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=code=>{throw Error("automation_schedule_stage_"+code);};
export function validateScheduleConsent(env){
 if(env.ETERNYX_AUTOMATION_STAGING_REF!==STAGE||env.ETERNYX_AUTOMATION_PRODUCTION_REF!==PROD||
 env.ETERNYX_AUTOMATION_TWO_OWNER_MODE!=="ONE_TEMPORARY_WORKFLOW"||
 env.ETERNYX_AUTOMATION_TWO_OWNER_REVIEW!=="STAGING_TEST_ACCOUNTS_REVIEWED"||
 env.ETERNYX_AUTOMATION_TWO_OWNER_WRITE_CONSENT!=="I_AUTHORIZE_ONE_ISOLATED_STAGING_RUN"||
 env.ETERNYX_AUTOMATION_SCHEDULE_CONSENT!=="I_APPROVE_ONE_DISABLED_STAGING_SCHEDULE")fail("consent");
}
export function scheduleTransport(key,fetcher=fetch){
 return async(jwt,body,status=200)=>{
  if(!parseScheduleControlRequest(body).ok)fail("request");
  let r;
  try{r=await fetcher("https://"+STAGE+".supabase.co/functions/v1/automation-schedule-control",{
   method:"POST",redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(12000),
   headers:{apikey:key,Authorization:"Bearer "+jwt,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(body)
  });}catch{fail("transport");}
  if(r.status!==status||r.headers.get("location")!==null){await r.body?.cancel().catch(()=>{});fail("unexpected_http_"+r.status);}
  if(status!==200){await r.body?.cancel().catch(()=>{});return;}
  const reader=r.body?.getReader();if(!reader)fail("response");
  const parts=[];let total=0;
  try{for(;;){const x=await reader.read();if(x.done)break;total+=x.value.byteLength;if(total>40000)fail("response_limit");parts.push(x.value);}}
  finally{await reader.cancel().catch(()=>{});}
  let data;try{data=JSON.parse(Buffer.concat(parts).toString("utf8"));}catch{fail("response");}
  if(!data||typeof data!=="object"||Array.isArray(data))fail("response");
  return data;
 };
}
export function checkScheduleList(data){
 if(data?.source!=="authenticated_server"||data.schedulerEnabled!==false||data.encryptionConfigured!==true||
 data.workerConfigured!==true||data.scheduledOutputRetentionDays!==7||!Array.isArray(data.schedules)||data.schedules.length>3)fail("configuration");
 const seen=new Set();
 for(const s of data.schedules){
  if(!s||!UUID.test(s.id)||!UUID.test(s.workflow_id)||seen.has(s.id)||s.enabled!==false||
  !Number.isSafeInteger(s.revision)||s.revision<1||![60,1440,10080].includes(s.interval_minutes)||
  ["input_ciphertext","input_nonce","input","output","output_ciphertext","lease_token"].some(k=>k in s))fail("private_schedule_record");
  seen.add(s.id);
 }
 return data.schedules;
}
export async function runScheduleAdmission(env,{fetcher=fetch,uuid=randomUUID}={}){
 validateScheduleConsent(env);
 const session=await freshStageSignIn(env,fetcher);
 if(session.stagingRef!==STAGE)fail("target");
 const config=validateConfiguration({ETERNYX_STAGING_PROJECT_REF:STAGE,ETERNYX_PRODUCTION_PROJECT_REF:PROD,
 ETERNYX_STAGING_ENVIRONMENT_CLASS:"isolated-test-project",ETERNYX_STAGING_PUBLISHABLE_KEY:session.publicKey,
 ETERNYX_STAGING_OWNER_A_JWT:session.jwtA,ETERNYX_STAGING_OWNER_B_JWT:session.jwtB},"inspect",false);
 await runAcceptance(config,{fetcher});
 const t=createTransport(config,fetcher),a=body=>t.action(session.jwtA,body),b=body=>t.action(session.jwtB,body);
 const s=scheduleTransport(session.publicKey,fetcher),sa=(body,status)=>s(session.jwtA,body,status),sb=(body,status)=>s(session.jwtB,body,status);
 const list=async f=>{const r=await f({action:"list"});if(r.source!=="authenticated_server"||!Array.isArray(r.workflows))fail("workflows");return r.workflows;};
 const schedules=async f=>checkScheduleList(await f({action:"list"}));
 const [wa,wb,sca,scb]=await Promise.all([list(a),list(b),schedules(sa),schedules(sb)]);
 if(wa.length||wb.length||sca.length||scb.length)fail("dedicated_empty_accounts");
 const name="ETERNYX schedule admission "+uuid();let wid,sid,error,attempted=false,cleanup=false;
 const save={action:"save",intervalMinutes:60,input:"Bravo\nAlpha"};
 try{
  attempted=true;
  const w=await a({action:"save",name,steps:getWorkflowPreset("sort")});
  if(w.ok!==true||!UUID.test(w.workflow_id))fail("save_workflow");wid=w.workflow_id;
  const p=await a({action:"setWorkflowPolicy",workflowId:wid,maxInputCharacters:64,maxOutputCharacters:64,dailyRunLimit:2,allowWebhook:false,allowSchedule:true});
  if(p.ok!==true)fail("policy");
  await sb({...save,workflowId:wid},404);
  const initial=await sa({...save,workflowId:wid});
  if(initial.ok!==true||!UUID.test(initial.schedule_id)||initial.enabled!==false||initial.revision!==1)fail("save_schedule");
  sid=initial.schedule_id;
  const own=await schedules(sa);
  if(own.length!==1||own[0].id!==sid||own[0].workflow_id!==wid||(await schedules(sb)).length)fail("isolation");
  await sa({...save,workflowId:wid},409);
  await sb({action:"toggle",scheduleId:sid,enabled:false},404);
  await sb({action:"delete",scheduleId:sid},404);
  await sa({action:"toggle",scheduleId:sid,enabled:true},409);
  const edited=await sa({...save,workflowId:wid,scheduleId:sid,intervalMinutes:1440,input:"Delta\nCharlie"});
  if(edited.ok!==true||edited.schedule_id!==sid||edited.enabled!==false||edited.revision!==2)fail("edit");
  const row=(await schedules(sa))[0];
  if(row?.id!==sid||row.interval_minutes!==1440||row.revision!==2)fail("edit_persistence");
  const missing=uuid();if(!UUID.test(missing))fail("uuid");
  await sa({action:"output",runId:missing},404);await sb({action:"output",runId:missing},404);
  const removed=await sa({action:"delete",scheduleId:sid});
  if(removed.ok!==true||removed.schedule_id!==sid||(await schedules(sa)).length)fail("delete_schedule");
 }catch(e){error=e;}
 if(attempted&&!wid){
  try{const found=(await list(a)).filter(w=>w.name===name&&UUID.test(w.id));if(found.length===1)wid=found[0].id;else if(found.length>1)fail("ambiguous_cleanup");}
  catch{error=Error("automation_schedule_stage_cleanup_unavailable");}
 }
 if(wid){
  try{const removed=await a({action:"delete",workflowId:wid});if(removed.ok!==true||(await list(a)).some(w=>w.id===wid)||(await schedules(sa)).some(x=>x.workflow_id===wid))fail("cleanup");cleanup=true;}
  catch{error=Error("automation_schedule_stage_cleanup_failed");}
 }
 if(error)throw error;
 if(!cleanup||!sid)fail("incomplete");
 return {schema:"eternyx-disabled-schedule-admission-v1",stagingRef:STAGE,independentAccounts:2,encryptedScheduleSaveVerified:true,
 ownerIsolationVerified:true,duplicateScheduleDenied:true,foreignMutationDenied:true,disabledActivationDenied:true,
 revisionAndEditVerified:true,missingOutputDenied:true,temporaryFixturesRemoved:true,schedulerActivated:false,
 workerInvoked:false,scheduledExecutionVerified:false,productionReady:false,releaseAuthorized:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 runScheduleAdmission(process.env).then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{
 console.error(typeof e?.message==="string"&&/^(automation_schedule_stage_|automation_stage_fresh_auth_|automation_two_owner_gate_|staging_)[a-z0-9_]+$/.test(e.message)?e.message:"automation_schedule_stage_unavailable");process.exitCode=1;});
}
