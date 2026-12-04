#!/usr/bin/env node
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {STAGING_REF} from "./labs-assessment-staging-package.mjs";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const source="scripts/sql/labs-ingress-privilege-readonly.sql";
const pin="712579758e87be2660893bfad7ef52588f33d890";
const blob=s=>createHash("sha1").update("blob "+Buffer.byteLength(s)+"\0").update(s).digest("hex");
export async function buildIngressPrivilegeAudit(ref,root=ROOT){
 if(ref!==STAGING_REF)throw Error("Staging-only catalog audit refused");
 const sql=await readFile(path.join(root,source),"utf8");
 if(blob(sql)!==pin||!sql.includes("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;")||!sql.trimEnd().endsWith("ROLLBACK;"))throw Error("Catalog audit source mismatch");
 return {sql,manifest:{schema:"eternyx.labs.ingress-audit-package.v1",targetProjectRef:ref,source,gitBlobSha:pin,sha256:createHash("sha256").update(sql).digest("hex"),readOnly:true,requiresExplicitApproval:true,requiresIndependentTargetVerification:true,automaticConnection:false,createsCredentials:false,activationAuthorized:false}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  if(process.argv.length!==4||!["--manifest","--sql"].includes(process.argv[2]))throw Error("Invalid mode");
  const p=await buildIngressPrivilegeAudit(process.argv[3]);
  process.stdout.write(process.argv[2]==="--sql"?p.sql:JSON.stringify(p.manifest,null,2)+"\n");
 }catch{console.error("Catalog audit package refused");process.exitCode=1;}
}
