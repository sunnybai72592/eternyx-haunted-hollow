import {validateStagingRlsReadOnlyConfig} from "./stagingRlsConfig.mjs";
export const APPROVAL="I_APPROVE_ONE_SYNTHETIC_LMS_JOURNEY";
export const RECOVERY_APPROVAL="I_APPROVE_EXISTING_LMS_REVISION_TWO_RECOVERY";
export const RECOVERY_TITLE="ETERNYX synthetic LMS acceptance / 46503361138";
const expected=["rls-education-a@example.com","rls-education-b@example.com","rls-education-instructor@example.com","rls-education-operator@example.com"];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const must=x=>{if(!x)throw Error("LMS acceptance blocked");};
const ok=r=>{must(r&&!r.error);return r.data;};
const denied=r=>r?.error?.code==="42501";
export function conflict(r){return r?.status===409&&r?.error?.code==="PT409"&&r.error.message==="Draft revision conflict";}
function checkConflict(r,phase){
 const code=typeof r?.error?.code==="string"&&/^[A-Z0-9]{5,10}$/.test(r.error.code)?r.error.code:"other";
 const status=Number.isInteger(r?.status)&&r.status>=0&&r.status<=599?r.status:0;
 console.log("CONFLICT "+phase+" status="+status+" code="+code);
 must(conflict(r));
}
const normalize=x=>Array.isArray(x)?x.map(normalize):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,normalize(x[k])])):x;
const eq=(a,b)=>JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
export const CASES=Object.freeze(["four_real_identities","verified_roles","existing_entitlement_and_empty_fixture_preflight","non_instructor_authoring_denied","create_private_course","recover_owned_revision","foreign_draft_denied","save_revision","stale_edit_and_submit_denied","request_exact_revision","pending_course_immutable","independent_review","unauthorized_review_denied","publish_course","unenrolled_access_denied","admin_enroll_a","learner_content_and_b_isolation","complete_once_idempotently","fresh_session_persistent_progress","learner_analytics_matches_baseline","small_cohort_suppression","admin_revoke_a","revoked_read_write_denied","admin_reenroll_preserves_progress","final_revoke_and_retained_receipt","all_sessions_signed_out"]);
export const RECOVERY_CASES=Object.freeze([...CASES.slice(0,2),"recover_exact_revision_two",...CASES.slice(8)]);
export function config(env){
 const recovery=env.ETERNYX_EDU_LMS_APPROVAL===RECOVERY_APPROVAL;
 must((recovery||env.ETERNYX_EDU_LMS_APPROVAL===APPROVAL)&&env.ETERNYX_RLS_STAGING_REF==="mhodwvypfbxafamkrgsk"&&env.GITHUB_REF==="refs/heads/main"&&env.GITHUB_REPOSITORY==="sunnybai72592/eternyx-haunted-hollow"&&env.GITHUB_RUN_ATTEMPT==="1"&&/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID||"")&&/^[a-f0-9]{40}$/.test(env.GITHUB_SHA||"")&&!env.ETERNYX_EDU_STAGING_SERVICE_ROLE_KEY&&!env.ETERNYX_EDU_STAGING_DB_PASSWORD);
 const c=validateStagingRlsReadOnlyConfig(env);
 const accounts=[...c.accounts,{email:env.ETERNYX_RLS_INSTRUCTOR_EMAIL,password:env.ETERNYX_RLS_INSTRUCTOR_PASSWORD},{email:env.ETERNYX_EDU_FIXTURE_OPERATOR_EMAIL,password:env.ETERNYX_EDU_FIXTURE_OPERATOR_PASSWORD}];
 must(accounts.length===4&&accounts.every((x,i)=>x.email===expected[i]&&typeof x.password==="string"&&x.password.length>=12));
 return {...c,accounts,recovery,title:recovery?RECOVERY_TITLE:"ETERNYX synthetic LMS acceptance / "+env.GITHUB_RUN_ID};
}
export async function journey(c,makeClient,persist){
 const clients=[],ids=[],checks=[];let writes=false,id=null,baseline=null;
 const cases=c.recovery?RECOVERY_CASES:CASES;
 const draft={p_title:c.title,p_description:"Synthetic LMS acceptance only",p_lessons:[{title:"First lesson",body:"Read the synthetic learning material.",minutes:10},{title:"Second lesson",body:"Review the synthetic learning material.",minutes:15}]};
 const edited={...draft,p_lessons:[...draft.p_lessons.slice(0,1),{title:"Second lesson revised",body:"Review the revised synthetic material.",minutes:20}]};
 const report=()=>({schema:1,suite:c.recovery?"education-hosted-lms-recovery":"education-hosted-lms",original_run_id:c.recovery?"46503361138":null,checks:[...checks],writes_may_have_occurred:writes,automatic_retry_allowed:false,production_release_approved:false,outcome:checks.length===cases.length&&checks.every((r,i)=>r.check===cases[i]&&r.result==="passed")?"passed":"blocked"});
 const gate=async(name,fn,write=false)=>{if(write){writes=true;persist(report());}try{await fn();checks.push({check:name,result:"passed"});console.log("PASS "+name);}catch{checks.push({check:name,result:"failed"});console.log("FAIL "+name);throw Error("blocked");}finally{persist(report());}};
 const call=(client,name,args={})=>client.rpc("education_lms_"+name,args);
 const read=(client,name,args={})=>call(client,name,args).then(ok);
 const args=()=>({p_course:id});
 const enrollment=active=>({...args(),p_student:ids[0],p_active:active});
 const state=()=>read(clients[3],"admin_enrollment",{...args(),p_student:ids[0]});
 const inCatalog=async(client,found)=>must((await read(client,"catalog")).some(x=>x.id===id)===found);
 const open=client=>read(client,"open",args());
 const login=async(client,account)=>{const s=ok(await client.auth.signInWithPassword(account));const u=ok(await client.auth.getUser());must(uuid.test(u?.user?.id)&&s.user.id===u.user.id);return u.user.id;};
 try{
  await gate("four_real_identities",async()=>{for(const account of c.accounts){const client=makeClient();clients.push(client);ids.push(await login(client,account));}must(new Set(ids).size===4);});
  let [a,b,i,o]=clients;const guest=makeClient();
  await gate("verified_roles",async()=>{for(let n=0;n<4;n++){must(ok(await clients[n].rpc("is_admin"))===(n===3));must(ok(await clients[n].rpc("education_instructor_access"))?.approved===(n===2));}});
  if(c.recovery){
   await gate("recover_exact_revision_two",async()=>{
    must(c.title===RECOVERY_TITLE&&await read(a,"entitlement")==="allowed"&&await read(b,"entitlement")==="allowed");
    const owned=await read(i,"owned"),matches=owned.filter(x=>x.title.startsWith("ETERNYX synthetic LMS acceptance / "));
    must(matches.length===1&&matches[0].title===RECOVERY_TITLE&&matches[0].state==="draft"&&uuid.test(matches[0].id));
    id=matches[0].id;
    const x=await read(i,"load_draft",args());
    must(x.id===id&&x.title===RECOVERY_TITLE&&x.description===draft.p_description&&x.state==="draft"&&x.revision===2&&eq(x.lessons,edited.p_lessons));
    const queue=await read(o,"review_queue");
    must(queue.length<90&&!queue.some(x=>x.id===id));
    await inCatalog(a,false);await inCatalog(b,false);
    baseline=await read(a,"learner_analytics");
    must(Number.isSafeInteger(baseline.completed_lessons)&&Number.isSafeInteger(baseline.total_lessons)&&Number.isSafeInteger(baseline.active_courses));
   });
  }else{
  await gate("existing_entitlement_and_empty_fixture_preflight",async()=>{must(await read(a,"entitlement")==="allowed"&&await read(b,"entitlement")==="allowed");const owned=await read(i,"owned");must(owned.length<95&&!owned.some(x=>x.title.startsWith("ETERNYX synthetic LMS acceptance / ")));must((await read(o,"review_queue")).length<90);baseline=await read(a,"learner_analytics");must(Number.isSafeInteger(baseline.completed_lessons)&&Number.isSafeInteger(baseline.total_lessons)&&Number.isSafeInteger(baseline.active_courses));});
  await gate("non_instructor_authoring_denied",async()=>{for(const x of [a,b,guest])must(denied(await call(x,"create",draft)));},true);
  await gate("create_private_course",async()=>{id=await read(i,"create",draft);must(uuid.test(id));},true);
  await gate("recover_owned_revision",async()=>{const x=await read(i,"load_draft",args());must(x.id===id&&x.revision===1&&x.state==="draft"&&eq(x.lessons,draft.p_lessons));});
  await gate("foreign_draft_denied",async()=>{for(const x of [a,b,o,guest])must(denied(await call(x,"load_draft",args())));});
  await gate("save_revision",async()=>must(await read(i,"save_draft",{...args(),p_revision:1,...edited})===2),true);
  }
  await gate("stale_edit_and_submit_denied",async()=>{
   checkConflict(await call(i,"save_draft",{...args(),p_revision:1,...draft}),"save");
   checkConflict(await call(i,"request_revision",{...args(),p_revision:1}),"submit");
   const x=await read(i,"load_draft",args());
   must(x.revision===2&&x.state==="draft"&&eq(x.lessons,edited.p_lessons));
  },true);
  await gate("request_exact_revision",async()=>must(await read(i,"request_revision",{...args(),p_revision:2})===true),true);
  await gate("pending_course_immutable",async()=>must(denied(await call(i,"save_draft",{...args(),p_revision:2,...draft}))),true);
  await gate("independent_review",async()=>{const rows=await read(o,"review_queue");const x=rows.find(x=>x.id===id);must(x?.lesson_count===2&&!Object.hasOwn(x,"lessons"));const content=await read(o,"review_content",args());must(content.id===id&&eq(content.lessons,edited.p_lessons));});
  await gate("unauthorized_review_denied",async()=>{for(const x of [a,b,i,guest])must(denied(await call(x,"review",{...args(),p_approve:true})));},true);
  await gate("publish_course",async()=>must(await read(o,"review",{...args(),p_approve:true})===true),true);
  await gate("unenrolled_access_denied",async()=>{for(const x of [a,b]){await inCatalog(x,false);must(denied(await call(x,"open",args())));}must(denied(await call(guest,"open",args())));});
  await gate("admin_enroll_a",async()=>{must(await read(o,"enroll",enrollment(true))===true);const x=await state();must(x.state==="active"&&x.completed_count===0);},true);
  await gate("learner_content_and_b_isolation",async()=>{await inCatalog(a,true);await inCatalog(b,false);const x=await open(a);must(x.id===id&&eq(x.lessons,edited.p_lessons)&&eq(x.completed,[]));must(denied(await call(b,"open",args())));must(denied(await call(b,"complete",{...args(),p_lesson:1})));},true);
  await gate("complete_once_idempotently",async()=>{for(let n=0;n<2;n++)must(await read(a,"complete",{...args(),p_lesson:1})===true);must(eq((await open(a)).completed,[1]));must((await state()).completed_count===1);},true);
  await gate("fresh_session_persistent_progress",async()=>{must(!(await a.auth.signOut({scope:"local"})).error);a=makeClient();clients[0]=a;must(await login(a,c.accounts[0])===ids[0]);must(eq((await open(a)).completed,[1]));});
  await gate("learner_analytics_matches_baseline",async()=>{const x=await read(a,"learner_analytics");must(x.active_courses===baseline.active_courses+1&&x.total_lessons===baseline.total_lessons+2&&x.completed_lessons===baseline.completed_lessons+1&&x.daily.length===30);});
  await gate("small_cohort_suppression",async()=>{const x=await read(i,"instructor_analytics",args());must(x.active_learners===1&&x.completed_learners===null&&x.completed_lessons===null);must(denied(await call(b,"instructor_analytics",args())));});
  await gate("admin_revoke_a",async()=>must(await read(o,"enroll",enrollment(false))===true),true);
  await gate("revoked_read_write_denied",async()=>{await inCatalog(a,false);must(denied(await call(a,"open",args()))&&denied(await call(a,"complete",{...args(),p_lesson:2})));const x=await state();must(x.state==="revoked"&&x.completed_count===1);});
  await gate("admin_reenroll_preserves_progress",async()=>{must(await read(o,"enroll",enrollment(true))===true);must(eq((await open(a)).completed,[1]));},true);
  await gate("final_revoke_and_retained_receipt",async()=>{must(await read(o,"enroll",enrollment(false))===true);const x=await state();must(x.state==="revoked"&&x.completed_count===1);await inCatalog(a,false);must(denied(await call(a,"open",args())));},true);
 }catch{/* sanitized fixed check IDs only; never retry mutations */}
 finally{let signed=clients.length===4;for(const x of clients){try{if((await x.auth.signOut({scope:"local"})).error)signed=false;}catch{signed=false;}}checks.push({check:"all_sessions_signed_out",result:signed?"passed":"failed"});persist(report());}
 return report();
}
