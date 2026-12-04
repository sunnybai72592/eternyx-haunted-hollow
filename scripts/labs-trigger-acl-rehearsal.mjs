#!/usr/bin/env node
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {STAGING_REF} from "./labs-assessment-staging-package.mjs";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const source="scripts/sql/labs-trigger-acl-rollback-rehearsal.sql";
const pin="e31a70c9bfc6a966fc8c503fa8947dc060217a64";
export async function buildTriggerAclRehearsal(ref,root=ROOT){
 if(ref!==STAGING_REF)throw Error("Staging-only rehearsal refused");
 const sql=await readFile(path.join(root,source),"utf8");
 const blob=createHash("sha1").update("blob "+Buffer.byteLength(sql)+"\0").update(sql).digest("hex");
 if(blob!==pin||!sql.trimEnd().endsWith("ROLLBACK;")||/\bCOMMIT\s*;/i.test(sql))throw Error("Rollback source mismatch");
 return {sql,manifest:{schema:"eternyx.labs.trigger-acl-package.v1",targetProjectRef:ref,source,gitBlobSha:pin,
 sha256:createHash("sha256").update(sql).digest("hex"),rollbackOnly:true,targetedFunctionCount:3,
 requiresExplicitApproval:true,requiresIndependentTargetVerification:true,automaticConnection:false,
 permanentChangeAuthorized:false,activationAuthorized:false}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  if(process.argv.length!==4||!["--manifest","--rollback-sql"].includes(process.argv[2]))throw Error("Invalid mode");
  const p=await buildTriggerAclRehearsal(process.argv[3]);
  process.stdout.write(process.argv[2]==="--rollback-sql"?p.sql:JSON.stringify(p.manifest,null,2)+"\n");
 }catch{console.error("Rollback rehearsal package refused");process.exitCode=1;}
}
