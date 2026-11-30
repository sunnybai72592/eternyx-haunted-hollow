// Operator-supervised staging-only test. No global activation, cron, or providers.
// Fixture IDs are disposable non-secret identifiers; never print tokens, keys or payloads.
import {randomUUID} from "node:crypto";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {createInterface} from "node:readline/promises";
import {freshStageSignIn} from "./automation-staging-fresh-auth.mjs";
import {createTransport,validateConfiguration,runAcceptance} from "./automation-staging-acceptance.mjs";
import {scheduleTransport,checkScheduleList} from "./automation-staging-schedule-admission.mjs";
import {getWorkflowPreset,runLocalWorkflow} from "../src/lib/automationWorkflow.mjs";
const STAGE="mhodwvypfbxafamkrgsk",PROD="wcncuarekaofmfurbtbh";
const EMAIL_A="automation-test-a@example.com",EMAIL_B="automation-test-b@example.com";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEY=/^[a-f0-9]{64}$/i;
const STEPS=getWorkflowPreset("sort"),INPUT="Bravo\nAlpha",EXPECTED=runLocalWorkflow(INPUT,STEPS);
const fail=code=>{throw Error("automation_worker_stage_"+code);};
export function validateWorkerConsent(env){
 if(env.ETERNYX_AUTOMATION_STAGING_REF!==STAGE||env.ETERNYX_AUTOMATION_PRODUCTION_REF!==PROD||
 env.ETERNYX_AUTOMATION_TWO_OWNER_MODE!=="ONE_TEMPORARY_WORKFLOW"||
 env.ETERNYX_AUTOMATION_TWO_OWNER_REVIEW!=="STAGING_TEST_ACCOUNTS_REVIEWED"||
 env.ETERNYX_AUTOMATION_TWO_OWNER_WRITE_CONSENT!=="I_AUTHORIZE_ONE_ISOLATED_STAGING_RUN"||
 env.ETERNYX_AUTOMATION_WORKER_CONSENT!=="I_APPROVE_ONE_SUPERVISED_STAGING_WORKER_RUN"||
 env.ETERNYX_AUTOMATION_STAGING_OWNER_A_EMAIL!==EMAIL_A||env.ETERNYX_AUTOMATION_STAGING_OWNER_B_EMAIL!==EMAIL_B||
 !KEY.test(env.ETERNYX_AUTOMATION_LOCAL_WORKER_KEY??""))fail("consent_or_configuration");
}
export function verifyWorkerReceipt(data,processed){
 if(data?.source!=="trusted_scheduler_worker"||data.acceptanceMode!==true||data.schedulerEnabled!==false||
 data.processed!==processed||data.failed!==0||data.deferred!==0||data.leaseRecoveryUnconfirmed!==0)
 fail("worker_receipt");
}
export async function tickOnce(key,{fetcher=fetch,denied=false}={}){
 if(!denied&&(!KEY.test(key??"")))fail("worker_key_format");
 let response;
 try{response=await fetcher("https://"+STAGE+".supabase.co/functions/v1/automation-scheduler-worker",{
 method:"POST",redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(20000),
 headers:{"Content-Type":"application/json",Accept:"application/json",...(!denied?{"x-eternyx-scheduler-key":key}:{})},
 body:'{"action":"acceptance_tick"}'});}catch{fail("worker_transport");}
 const status=denied?401:200;
 if(response.status!==status||response.headers.get("location")!==null){await response.body?.cancel().catch(()=>{});fail("worker_http_"+response.status);}
 if(denied){await response.body?.cancel().catch(()=>{});return;}
 const reader=response.body?.getReader();if(!reader)fail("worker_response");
 const parts=[];let size=0;
 try{for(;;){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>8192)fail("worker_response_limit");parts.push(x.value);}}
 finally{await reader.cancel().catch(()=>{});}
 try{return JSON.parse(Buffer.concat(parts).toString("utf8"));}catch{fail("worker_response");}
}
export async function runWorkerAcceptance(env,{fetcher=fetch,uuid=randomUUID,waitForOperator}={}){
 validateWorkerConsent(env);if(typeof waitForOperator!=="function")fail("operator_required");
 const key=env.ETERNYX_AUTOMATION_LOCAL_WORKER_KEY;
 const auth=await freshStageSignIn(env,fetcher);
 if(auth.stagingRef!==STAGE)fail("target");
 const config=validateConfiguration({ETERNYX_STAGING_PROJECT_REF:STAGE,ETERNYX_PRODUCTION_PROJECT_REF:PROD,
 ETERNYX_STAGING_ENVIRONMENT_CLASS:"isolated-test-project",ETERNYX_STAGING_PUBLISHABLE_KEY:auth.publicKey,
 ETERNYX_STAGING_OWNER_A_JWT:auth.jwtA,ETERNYX_STAGING_OWNER_B_JWT:auth.jwtB},"inspect",false);
 await runAcceptance(config,{fetcher});
 const t=createTransport(config,fetcher),a=body=>t.action(auth.jwtA,body),b=body=>t.action(auth.jwtB,body);
 const s=scheduleTransport(auth.publicKey,fetcher),sa=(body,status)=>s(auth.jwtA,body,status),sb=(body,status)=>s(auth.jwtB,body,status);
 const list=async f=>{const r=await f({action:"list"});if(r.source!=="authenticated_server"||!Array.isArray(r.workflows))fail("workflows");return r.workflows;};
 const scheduleList=async f=>checkScheduleList(await f({action:"list"}));
 const history=async f=>{const r=await f({action:"history"});if(r.source!=="authenticated_server"||r.rawInputsStored!==false||r.rawOutputsStored!==false||!Array.isArray(r.runs))fail("history");return r.runs;};
 const [wa,wb,sca,scb]=await Promise.all([list(a),list(b),scheduleList(sa),scheduleList(sb)]);
 if(wa.length||wb.length||sca.length||scb.length)fail("dedicated_empty_accounts");
 // No fixture exists yet. Operator must separately verify no armed gate.
 await tickOnce(undefined,{fetcher,denied:true});
 // Do not make an authenticated pre-arm worker call; a different armed
 // ticket must never be consumed by this local runner.
 const name="ETERNYX scheduler once "+uuid();let wid,sid,runId,error,attempted=false,cleanup=false;
 try{
  attempted=true;
  const w=await a({action:"save",name,steps:STEPS});
  if(w.ok!==true||!UUID.test(w.workflow_id))fail("workflow_save");wid=w.workflow_id;
  const p=await a({action:"setWorkflowPolicy",workflowId:wid,maxInputCharacters:64,maxOutputCharacters:64,dailyRunLimit:2,allowWebhook:false,allowSchedule:true});
  if(p.ok!==true)fail("policy");
  const saved=await sa({action:"save",workflowId:wid,intervalMinutes:60,input:INPUT});
  if(saved.ok!==true||saved.enabled!==false||saved.revision!==1||!UUID.test(saved.schedule_id))fail("schedule_save");
  sid=saved.schedule_id;
  const own=await scheduleList(sa);
  if(own.length!==1||own[0].id!==sid||own[0].workflow_id!==wid||(await scheduleList(sb)).length||(await list(b)).length)fail("isolation");
  await sb({action:"delete",scheduleId:sid},404);
  await sa({action:"toggle",scheduleId:sid,enabled:true},409);
  // Wait for the trusted operator to inspect and arm THIS exact fixture.
  if(await waitForOperator({scheduleId:sid,workflowId:wid})!=="ARMED")fail("operator_cancelled");
  verifyWorkerReceipt(await tickOnce(key,{fetcher}),1);
  const rows=await scheduleList(sa);
  if(rows.length!==1||rows[0].id!==sid||rows[0].last_status!=="completed"||rows[0].attempt_count!==0)fail("disarm");
  const owned=(await history(a)).filter(r=>r.workflow_id===wid&&r.schedule_id===sid&&r.trigger_type==="scheduled"&&r.status==="completed");
  if(owned.length!==1||!UUID.test(owned[0].id))fail("scheduled_history");runId=owned[0].id;
  const output=await sa({action:"output",runId});
  if(output.source!=="authenticated_server"||output.runId!==runId||output.output!==EXPECTED.output||
     !Number.isFinite(Date.parse(output.expiresAt))||Date.parse(output.expiresAt)<=Date.now())fail("encrypted_output");
  await sb({action:"output",runId},404);
  if((await history(b)).some(r=>r.id===runId||r.workflow_id===wid))fail("private_history");
  verifyWorkerReceipt(await tickOnce(key,{fetcher}),0);
  if((await history(a)).filter(r=>r.workflow_id===wid).length!==1)fail("duplicate");
 }catch(e){error=e;}
 if(attempted&&!wid){
  try{const found=(await list(a)).filter(w=>w.name===name&&UUID.test(w.id));if(found.length===1)wid=found[0].id;else if(found.length>1)fail("ambiguous_cleanup");}
  catch{error=Error("automation_worker_stage_cleanup_unavailable");}
 }
 if(wid){
  try{
   // Do not remove an in-flight or ambiguously active lease. The operator
   // must inspect it after expiry; global enable remains fenced.
   const rows=await scheduleList(sa);
   if(rows.some(x=>x.workflow_id===wid&&x.last_status==="processing"))fail("operator_cleanup_required");
   const gone=await a({action:"delete",workflowId:wid});
   if(gone.ok!==true||(await list(a)).some(w=>w.id===wid)||(await scheduleList(sa)).some(x=>x.workflow_id===wid))fail("cleanup");
   cleanup=true;
  }catch{error=Error("automation_worker_stage_operator_cleanup_required");}
 }
 if(error)throw error;
 if(!cleanup||!runId)fail("incomplete");
 if((await history(a)).filter(r=>r.id===runId&&r.workflow_id===null&&r.schedule_id===null).length!==1)fail("retained_history");
 return {schema:"eternyx-supervised-worker-acceptance-v1",stagingRef:STAGE,independentAccounts:2,
 workerCredentialRequired:true,scheduledExecutionVerified:true,encryptedOutputVerified:true,foreignOutputDenied:true,
 privateHistoryVerified:true,duplicateTickDenied:true,automaticDisarmVerified:true,temporaryFixturesRemoved:true,
 retainedMetadataVerified:true,globalSchedulerEnabled:false,externalProvidersCalled:false,productionReady:false,releaseAuthorized:false,
 operatorPackageRestorationPending:true};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const rl=createInterface({input:process.stdin,output:process.stdout});
 runWorkerAcceptance(process.env,{waitForOperator:async ids=>{
  console.log(JSON.stringify({schema:"eternyx-worker-fixture-awaiting-operator-v1",...ids},null,2));
  return rl.question("After the operator confirms this exact ticket is armed, type ARMED (or CANCEL): ",{signal:AbortSignal.timeout(600000)});
 }}).then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{
 console.error(typeof e?.message==="string"&&/^(automation_worker_stage_|automation_stage_fresh_auth_|automation_two_owner_gate_|automation_schedule_stage_|staging_)[a-z0-9_]+$/.test(e.message)?e.message:"automation_worker_stage_unavailable");process.exitCode=1;
 }).finally(()=>rl.close());
}
