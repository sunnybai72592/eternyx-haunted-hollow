#!/usr/bin/env node
// Phase 24: operator-run real private Storage read checks, staging ONLY.
// No uploads, file deletions, data updates, migrations or token logging.
import {createHash,randomUUID} from "node:crypto";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {createStagingClient,validateWorkspaceStagingConfig}
  from "./workspace-team-staging-acceptance.mjs";
import {
  STORAGE_BUCKET,validateStorageConfig,validateFileFixture,
  explicitlyDenied,safePrivateStorageReport,storageWriteDenied,storageDeleteDenied,storageObjectMissing,storageLifecycleReport
} from "../src/lib/workspaceStorageAcceptance.mjs";
function guard(ok,name){
  if(!ok)throw Error("Workspace storage blocked: "+name);
}
export function validatePrivateStorageConfig(env){
  return validateStorageConfig(env,validateWorkspaceStagingConfig(env));
}
async function auth(client,person){
  const s=await client.auth.signInWithPassword({email:person.email,password:person.password});
  guard(!s.error&&!!s.data?.user?.id,"real-staging-auth-required");
  const verified=await client.auth.getUser();
  guard(!verified.error&&verified.data?.user?.id===s.data.user.id,"auth-identity-drift");
  return s.data.user.id;
}
async function ownerRow(client,table,id,fields){
  const r=await client.from(table).select(fields).eq("id",id).limit(2);
  guard(!r.error&&r.data?.length===1,"owner-fixture-unavailable");
  return r.data[0];
}
async function unrelated(client,table,id,anonymous=false){
  const r=await client.from(table).select("id").eq("id",id).limit(1);
  if(anonymous&&r.error?.code==="42501"&&r.data==null)return;
  guard(!r.error&&Array.isArray(r.data)&&r.data.length===0,
    "unrelated-account-can-read-private-metadata");
}
async function deniedStorage(client,key){
  const storage=client.storage.from(STORAGE_BUCKET);
  const file=await storage.download(key);
  guard(explicitlyDenied(file),"unauthorized-private-bytes-not-denied");
  const signed=await storage.createSignedUrl(key,60);
  guard(explicitlyDenied(signed),"unauthorized-signed-url-not-denied");
}
async function publicEndpointBlocked(owner,key,fetcher){
  const publicUrl=owner.storage.from(STORAGE_BUCKET).getPublicUrl(key).data?.publicUrl;
  guard(typeof publicUrl==="string"&&
    new URL(publicUrl).pathname.startsWith("/storage/v1/object/public/workspace-private/"),
    "invalid-public-file-url");
  let response;
  try{
    response=await fetcher(publicUrl,{method:"GET",redirect:"manual",
      signal:AbortSignal.timeout(12000)});
  }catch{throw Error("Workspace storage blocked: unauthenticated-public-endpoint-unreachable");}
  guard([400,401,403,404].includes(response.status),"private-file-publicly-accessible");
  try{await response.body?.cancel();}catch{}
}
async function exactBytes(bucket,key,expected){
  const downloaded=await bucket.download(key);
  guard(!downloaded.error&&typeof downloaded.data?.arrayBuffer==="function","disposable-download-failed");
  const actual=Buffer.from(await downloaded.data.arrayBuffer());
  guard(actual.equals(expected),"disposable-byte-integrity-failed");
}
async function missingObject(bucket,key){
  guard(storageObjectMissing(await bucket.download(key)),"disposable-object-not-proven-absent");
}
export async function runDisposableStorageLifecycle(config,clients,anon,ids,row,originalBytes,approval){
  guard(config.url==="https://mhodwvypfbxafamkrgsk.supabase.co"&&
    approval?.accounts?.length===4&&ids.every((id,i)=>id===approval.accounts[i])&&
    row.project_id===config.ids.PRIVATE_PROJECT_ID&&row.title==="Private fixture file",
    "dedicated-storage-lifecycle-scope-required");
  const markers=[];
  for(let i=0;i<4;i++){
    const auth=await clients[i].auth.getUser();
    const marker=auth.data?.user?.app_metadata?.eternyx_workspace_test_fixture;
    guard(!auth.error&&auth.data?.user?.id===ids[i]&&typeof marker==="string"&&/^[a-f0-9]{16}$/.test(marker),"dedicated-storage-auth-required");
    markers.push(marker);
  }
  guard(new Set(markers).size===1&&markers[0]===approval.marker,"fixture-marker-mismatch");
  const owner=clients[0],bucket=owner.storage.from(STORAGE_BUCKET);
  const project=await ownerRow(owner,"workspace_projects",row.project_id,"id,owner_id,name,description,status");
  guard(project.owner_id===ids[0]&&project.status==="active"&&project.name==="ETERNYX STAGING PRIVATE FIXTURE"&&
    project.description==="Non-sensitive synthetic fixture","dedicated-private-project-required");
  const prefix=ids[0]+"/"+row.project_id+"/";
  const key=prefix+randomUUID()+"-lifecycle.txt";
  const deniedKeys=[...clients.slice(1),anon].map(()=>prefix+randomUUID()+"-denial.txt");
  const bytes=Buffer.from("ETERNYX disposable storage lifecycle "+randomUUID()+"\n");
  const changed=Buffer.from("Synthetic forbidden replacement\n");
  const options={contentType:"text/plain",upsert:false};
  const checks=[],touched=new Set();
  const upload=async()=>{
    touched.add(key);
    const result=await bucket.upload(key,bytes,options);
    guard(!result.error&&result.data?.path===key,"owner-disposable-upload-failed");
    await exactBytes(bucket,key,bytes);
  };
  const remove=async(target)=>{
    const result=await bucket.remove([target]);
    guard(!result.error,"disposable-cleanup-remove-failed");
    await missingObject(bucket,target);
    touched.delete(target);
  };
  let failed=null;
  try{
    await missingObject(bucket,key);
    await upload();checks.push("disposable_owner_upload_and_hash");
    const others=[...clients.slice(1),anon];
    for(let i=0;i<others.length;i++){
      await missingObject(bucket,deniedKeys[i]);
      touched.add(deniedKeys[i]);
      const result=await others[i].storage.from(STORAGE_BUCKET).upload(deniedKeys[i],changed,options);
      guard(storageWriteDenied(result),"foreign-prefix-upload-not-denied");
      await missingObject(bucket,deniedKeys[i]);touched.delete(deniedKeys[i]);
    }
    checks.push("foreign_prefix_upload_denied");
    for(const client of others){
      const result=await client.storage.from(STORAGE_BUCKET).upload(key,changed,{...options,upsert:true});
      guard(storageWriteDenied(result),"foreign-overwrite-not-denied");
      await exactBytes(bucket,key,bytes);
    }
    checks.push("foreign_overwrite_denied");
    for(const client of others){
      const result=await client.storage.from(STORAGE_BUCKET).remove([key]);
      guard(storageDeleteDenied(result),"foreign-delete-not-denied");
      await exactBytes(bucket,key,bytes);
    }
    checks.push("foreign_delete_preserves_bytes");
    guard(storageWriteDenied(await bucket.upload(key,changed,{...options,upsert:true})),"owner-overwrite-not-denied");
    await exactBytes(bucket,key,bytes);checks.push("owner_overwrite_denied");
    await remove(key);checks.push("owner_delete_and_missing_verified");
    await upload();checks.push("owner_restore_exact_bytes");
  }catch(e){failed=e;}
  // Only random, prechecked paths from this run. Never remove the registered original.
  let cleanupFailed=false;
  for(const target of touched){
    try{await remove(target);}catch{cleanupFailed=true;}
  }
  guard(!cleanupFailed,"disposable-cleanup-unverified-inspect-staging-fixture");
  if(failed)throw failed;
  checks.push("disposable_cleanup_verified");
  await exactBytes(bucket,row.storage_path,originalBytes);
  checks.push("original_fixture_unchanged");
  return checks;
}
export async function runPrivateStorageReadOnly(config,clientFactory=createStagingClient,fetcher=fetch,{lifecycleApproval=null}={}){
  const clients=config.people.map(()=>clientFactory(config.url,config.key));
  const anon=clientFactory(config.url,config.key);
  const ids=[];
  for(let i=0;i<4;i++)ids.push(await auth(clients[i],config.people[i]));
  guard(new Set(ids).size===4,"identities-not-distinct");
  const checks=["four_distinct_verified_accounts"];
  const owner=clients[0];
  const row=await ownerRow(owner,"workspace_items",config.storageItemId,
    "id,kind,owner_id,project_id,storage_path,file_size,mime_type,title");
  const {path:key,size}=validateFileFixture(row,config.storageItemId,ids[0]);
  const project=await ownerRow(owner,"workspace_projects",row.project_id,"id,owner_id");
  guard(project.owner_id===ids[0],"file-project-owner-mismatch");
  checks.push("verified_private_file_and_owner_project");
  for(const client of [...clients.slice(1),anon]){
    await unrelated(client,"workspace_items",row.id,client===anon);
    await unrelated(client,"workspace_projects",row.project_id,client===anon);
  }
  checks.push("private_metadata_hidden_from_other_accounts");
  const download=await owner.storage.from(STORAGE_BUCKET).download(key);
  guard(!download.error&&download.data?.size===size&&
    typeof download.data.arrayBuffer==="function","owner-file-download-or-size-failed");
  const bytes=Buffer.from(await download.data.arrayBuffer());
  guard(bytes.length===size,"owner-download-truncated");
  guard(createHash("sha256").update(bytes).digest("hex")===config.expectedDigest,
    "trusted-file-hash-mismatch");
  checks.push("owner_bytes_match_size_and_trusted_hash");
  for(const client of [...clients.slice(1),anon])await deniedStorage(client,key);
  checks.push("other_accounts_cannot_download_or_sign");
  await publicEndpointBlocked(owner,key,fetcher);
  checks.push("anonymous_public_url_is_not_accessible");
  const readReport=safePrivateStorageReport(checks);
  if(lifecycleApproval===null)return readReport;
  return storageLifecycleReport(readReport,await runDisposableStorageLifecycle(config,clients,anon,ids,row,bytes,lifecycleApproval));
}
const isCli=process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url);
if(isCli){
  const arg=process.argv[2];
  if(arg==="--help")process.stdout.write(
    "Read-only staging Storage check requires Phase21 WORKSPACE_STAGING_* keys and:\n"+
    "WORKSPACE_STAGING_STORAGE_FILE_ITEM_ID=<existing file item UUID>\n"+
    "WORKSPACE_STAGING_STORAGE_SHA256=<trusted 64-digit SHA256 hex>\n"+
    "WORKSPACE_STAGING_STORAGE_CONFIRM=PRIVATE_FIXTURE_BYTES_READ_ONLY_STAGING\n");
  else if(arg==="--config-check"||arg==="--run"){
    try{
      const cfg=validatePrivateStorageConfig(process.env);
      if(arg==="--config-check")process.stdout.write(
        "Staging private file config accepted; no network or Storage reads.\n");
      else process.stdout.write(JSON.stringify(await runPrivateStorageReadOnly(cfg),null,2)+"\n");
    }catch(e){
      // Stable error codes only. Never log SDK error data, private keys or bytes.
      const msg=e instanceof Error&&e.message.startsWith("Workspace storage blocked: ")?
        e.message:"Workspace storage blocked: unexpected-private-object-check-failure";
      process.stderr.write(msg+"\n");process.exitCode=1;
    }
  }else{
    process.stderr.write("Use --help, --config-check or --run.\n");
    process.exitCode=2;
  }
}
