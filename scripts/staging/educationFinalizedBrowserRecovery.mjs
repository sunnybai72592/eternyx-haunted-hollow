// Read-only authenticated lookup of the exact already-finalized synthetic journey.
import {createClient} from "@supabase/supabase-js";
import {mkdirSync,rmSync,writeFileSync} from "node:fs";
import {validateStagingRlsReadOnlyConfig} from "./stagingRlsConfig.mjs";
const path="test-results/education-journey-ui-target-private.json";
const must=x=>{if(!x)throw Error("recovery blocked");};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ok=r=>{must(r&&!r.error);return r.data;};
export async function recoverFinalizedTarget(env,makeClient){
 must(env.ETERNYX_EDU_RELEASE_MODE==="browser_recovery"&&env.ETERNYX_EDU_BROWSER_RECOVERY_APPROVAL==="I_APPROVE_READ_ONLY_EXISTING_FINALIZED_EDUCATION_RESULT"&&
 env.ETERNYX_RLS_STAGING_REF==="mhodwvypfbxafamkrgsk"&&env.GITHUB_REF==="refs/heads/main"&&env.GITHUB_REPOSITORY==="sunnybai72592/eternyx-haunted-hollow"&&
 /^[a-f0-9]{40}$/.test(env.GITHUB_SHA||"")&&/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID||"")&&/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ATTEMPT||"")&&
 !env.ETERNYX_EDU_STAGING_SERVICE_ROLE_KEY&&!env.ETERNYX_EDU_STAGING_DB_PASSWORD);
 const c=validateStagingRlsReadOnlyConfig(env),clients=[];
 try{
  const ids=[];
  for(const account of c.accounts){
   const client=makeClient(c);clients.push(client);
   const login=ok(await client.auth.signInWithPassword(account)),user=ok(await client.auth.getUser());
   must(uuid.test(user?.user?.id)&&login.user.id===user.user.id);
   ids.push(user.user.id);
   must(ok(await client.rpc("is_admin"))===false&&ok(await client.rpc("education_instructor_access"))?.approved===false);
  }
  must(ids.length===2&&ids[0]!==ids[1]);
  const [a,b]=clients;
  const catalog=ok(await a.rpc("education_student_enrolled_catalog"));
  const rows=catalog.filter(x=>x.title==="ETERNYX synthetic acceptance v1 / fresh"&&x.description==="Synthetic test fixture only; not a real credential");
  must(rows.length===1&&uuid.test(rows[0].id));
  const testId=rows[0].id;
  must(!ok(await b.rpc("education_student_enrolled_catalog")).some(x=>x.id===testId));
  const attempts=ok(await a.from("user_attempts").select("id,user_id,test_id,status").eq("test_id",testId).eq("user_id",ids[0]));
  must(attempts.length===1&&uuid.test(attempts[0].id)&&attempts[0].status==="submitted"&&attempts[0].user_id===ids[0]&&attempts[0].test_id===testId);
  const id=attempts[0].id;
  const grade=ok(await a.rpc("education_student_verified_result",{p_attempt_id:id}));
  must(grade.attempt_id===id&&grade.grade_status==="finalized"&&grade.score===7&&grade.max_score===7&&Number.isFinite(Date.parse(grade.finalized_at)));
  const deny=await b.rpc("education_student_verified_result",{p_attempt_id:id});
  must(deny.error?.code==="42501");
  return {schema:1,source_sha:env.GITHUB_SHA,github_run_id:env.GITHUB_RUN_ID,github_run_attempt:env.GITHUB_RUN_ATTEMPT,fresh_attempt_id:id,expected_score:7,expected_max:7};
 }finally{
  let signed=true;for(const c of clients){try{if((await c.auth.signOut({scope:"local"})).error)signed=false;}catch{signed=false;}}
  must(signed);
 }
}
import {pathToFileURL} from "node:url";
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  rmSync(path,{force:true});mkdirSync("test-results",{recursive:true});
  const target=await recoverFinalizedTarget(process.env,c=>createClient(c.url,c.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,redirect:"error",signal:AbortSignal.timeout(15000)})}}));
  writeFileSync(path,JSON.stringify(target)+"\n",{mode:0o600,flag:"wx"});
  process.stdout.write("PASS existing finalized synthetic exam receipt and cross-account denial; no exam writes.\n");
 }catch{rmSync(path,{force:true});process.stderr.write("BLOCKED: existing finalized exam or authenticated recovery configuration.\n");process.exitCode=1;}
}
