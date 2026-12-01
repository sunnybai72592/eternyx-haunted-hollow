#!/usr/bin/env node
// Explicit disposable staging rehearsal. Never run against production.
import {randomUUID} from "node:crypto";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {createStagingClient} from "./workspace-team-staging-acceptance.mjs";
import {createPrivateDeveloperSnapshot,restorePrivateDeveloperSnapshot,verifySnapshotCatalog,PRIVATE_SNAPSHOT_PREFIX} from "../src/lib/developerPrivateSnapshot.mjs";
export const REF="mhodwvypfbxafamkrgsk";
export const APPROVAL="RUN_DISPOSABLE_DEVELOPER_SNAPSHOT_ACCEPTANCE";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
function gate(ok,code){if(!ok)throw Error(code);}
export function snapshotConfig(env){
 const key=env.WORKSPACE_STAGING_PUBLISHABLE_KEY;
 gate(env.DEVELOPER_SNAPSHOT_CONFIRM===APPROVAL&&env.WORKSPACE_FIXTURE_COMPLETE==="true","approval-or-receipt-missing");
 gate(env.WORKSPACE_STAGING_PROJECT_REF===REF&&env.WORKSPACE_STAGING_URL==="https://"+REF+".supabase.co","exact-staging-required");
 gate(typeof key==="string"&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(key),"modern-publishable-key-required");
 const people=["OWNER","OUTSIDER"].map(role=>({id:env["WORKSPACE_FIXTURE_CREATED_"+role+"_ID"],email:env["WORKSPACE_STAGING_"+role+"_EMAIL"],password:env["WORKSPACE_STAGING_"+role+"_PASSWORD"]}));
 gate(people.every(p=>UUID.test(p.id||"")&&typeof p.email==="string"&&/^eternyx-workspace-[a-f0-9]{16}-(owner|outsider)@example\.com$/.test(p.email)&&typeof p.password==="string"&&p.password.length>=8),"disposable-fixture-credentials-required");
 gate(people[0].id!==people[1].id&&people[0].email!==people[1].email&&people[0].email.endsWith("-owner@example.com")&&people[1].email.endsWith("-outsider@example.com"),"distinct-fixture-accounts-required");
 const projectId=env.WORKSPACE_STAGING_PRIVATE_PROJECT_ID;
 gate(UUID.test(projectId||""),"fixture-project-required");
 return {url:env.WORKSPACE_STAGING_URL,key,people,projectId};
}
function take(result,code){gate(!result.error&&result.data!==null,code);return result.data;}
export function assertDenied(result,code){
 // A network error or invalid JWT is not evidence of RLS denial.
 gate(result&&((!result.error&&Array.isArray(result.data)&&result.data.length===0)||(result.error?.code==="42501"&&[401,403].includes(result.status))),code);
}
async function identity(client,person){
 const user=take(await client.auth.getUser(),"identity-verification-failed").user;
 gate(user?.id===person.id&&!user.is_anonymous&&user.email===person.email&&/^[a-f0-9]{16}$/.test(user.app_metadata?.eternyx_workspace_test_fixture||"")&&person.email.includes("-"+user.app_metadata.eternyx_workspace_test_fixture+"-"),"fixture-identity-mismatch");
 return user.app_metadata.eternyx_workspace_test_fixture;
}
const columns="id,owner_id,project_id,kind,title,revision,note_text";
export async function runSnapshotAcceptance(config,factory=createStagingClient){
 const [a,b,anon]=[0,1,2].map(()=>factory(config.url,config.key));
 const [owner,outsider]=config.people;
 const target=config.projectId,checks=[];
 const itemId=randomUUID(),title="ETERNYX synthetic developer snapshot "+itemId;
 const project={id:randomUUID(),name:"Synthetic developer snapshot",files:[{name:"index.html",content:"<main>42</main>"},{name:"app.ts",content:"export const answer:number=42;"}]};
 const body=await createPrivateDeveloperSnapshot(project);
 let attempted=false,cleanup=false,stage="login",failed=false;
 async function read(client){return client.from("workspace_items").select(columns).eq("id",itemId).limit(2);}
 async function owned(){const rows=take(await read(a),"owner-read-failed");gate(rows.length===1&&rows[0].owner_id===owner.id&&rows[0].project_id===target&&rows[0].note_text===body&&rows[0].title===title,"owner-snapshot-mismatch");return rows[0];}
 async function activeTarget(){
  const p=take(await a.from("workspace_projects").select("id,owner_id,name,status").eq("id",target).eq("owner_id",owner.id).single(),"fixture-project-unavailable");
  gate(p.id===target&&p.owner_id===owner.id&&p.status==="active"&&p.name==="ETERNYX STAGING PRIVATE FIXTURE","fixture-project-mismatch");
 }
 try{
  for(const [client,person] of [[a,owner],[b,outsider]])take(await client.auth.signInWithPassword({email:person.email,password:person.password}),"fixture-login-failed");
  gate(await identity(a,owner)===await identity(b,outsider),"fixture-cohort-mismatch");
  checks.push("two_distinct_verified_fixture_accounts");
  stage="destination";
  await activeTarget();assertDenied(await b.from("workspace_projects").select("id").eq("id",target),"foreign_project_visible");
  gate(take(await read(a),"initial-read-failed").length===0,"snapshot-id-collision");
  checks.push("active_private_fixture_verified");
  stage="insert";await identity(a,owner);attempted=true;
  const inserted=take(await a.from("workspace_items").insert({id:itemId,owner_id:owner.id,project_id:target,kind:"note",title,note_text:body}).select(columns).single(),"snapshot-insert-failed");
  gate(inserted.id===itemId&&inserted.note_text===body&&inserted.owner_id===owner.id&&inserted.project_id===target,"insert-receipt-mismatch");
  checks.push("owner_snapshot_saved");
  stage="catalog";
  const catalog=await a.from("workspace_items").select("id,owner_id,project_id,kind,title,revision",{count:"exact"}).eq("owner_id",owner.id).eq("project_id",target).eq("kind","note").like("note_text",PRIVATE_SNAPSHOT_PREFIX+"%").order("created_at",{ascending:false}).limit(100);
  gate(!catalog.error&&verifySnapshotCatalog(catalog.data,catalog.count,owner.id,target).some(x=>x.id===itemId),"snapshot-catalog-mismatch");
  checks.push("owner_snapshot_catalog_verified");
  stage="restore";
  const row=await owned(),newId=randomUUID(),scope={owner:owner.id,projectId:target,id:itemId,revision:row.revision,newId};
  const restored=await restorePrivateDeveloperSnapshot(row,scope);
  gate(JSON.stringify(restored)===JSON.stringify({...project,id:newId}),"restore-content-mismatch");
  checks.push("verified_independent_restore");
  let refused=false;try{await restorePrivateDeveloperSnapshot({...row,note_text:body.replace("<main>42</main>","<main>99</main>")},scope);}catch{refused=true;}
  gate(refused,"tampered_snapshot_accepted");
  refused=false;try{await restorePrivateDeveloperSnapshot(row,{...scope,revision:row.revision+1});}catch{refused=true;}
  gate(refused,"stale_snapshot_accepted");
  checks.push("tamper_and_stale_revision_refused");
  stage="authorization";await identity(b,outsider);
  assertDenied(await read(b),"foreign_snapshot_visible");
  assertDenied(await anon.from("workspace_items").select("id,note_text").eq("id",itemId).limit(2),"anonymous_snapshot_visible");
  checks.push("foreign_and_anonymous_reads_denied");
  assertDenied(await b.from("workspace_items").update({title:"Synthetic unauthorized change"}).eq("id",itemId).select("id"),"foreign_update_not_denied");
  await owned();checks.push("foreign_update_denied_owner_content_intact");
  stage="final_identity";await identity(a,owner);await identity(b,outsider);await activeTarget();
 }catch{
  failed=true;
 }finally{
  if(attempted){
   try{
    await identity(a,owner);
    const removal=await a.from("workspace_items").delete().eq("id",itemId).eq("owner_id",owner.id).eq("project_id",target).select("id");
    gate(!removal.error&&Array.isArray(removal.data)&&removal.data.every(x=>x.id===itemId),"cleanup-delete-failed");
    cleanup=take(await read(a),"cleanup-verification-failed").length===0;
   }catch{cleanup=false;}
   // No secrets/IDs emitted. Failure reports still require operator review;
   // the unique synthetic title identifies the fixture in the owner's Workspace.
   if(!cleanup)process.stderr.write("Synthetic snapshot cleanup unconfirmed. Inspect only the disposable owner Workspace before retrying.\n");
  }
 }
 return {schema:"eternyx-developer-snapshot-staging-v1",status:!failed&&cleanup?"passed":"failed",...(failed?{failedStage:stage}:{}),checks:[...checks,...(cleanup?["synthetic_snapshot_removed"]:[])],cleanupVerified:cleanup,productionCertified:false,browserAcceptanceVerified:false,activationAllowed:false};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const args=process.argv.slice(2),cfg=snapshotConfig(process.env);
  if(args.length===1&&args[0]==="--config-check")console.log("Disposable staging snapshot configuration verified; no network calls.");
  else if(args.length===1&&args[0]==="--run"){const report=await runSnapshotAcceptance(cfg);console.log(JSON.stringify(report,null,2));if(report.status!=="passed")process.exitCode=1;}
  else throw Error("invalid-command");
 }catch{console.error("Developer snapshot acceptance refused; verify protected receipt and explicit approval.");process.exitCode=1;}
}
