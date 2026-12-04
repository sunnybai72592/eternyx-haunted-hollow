/** Offline, read-only operator preflight. Does not spawn psql, resolve DNS,
 * create credentials, contact Auth, open sockets or authorize activation.
 */
import {createHash,X509Certificate} from "node:crypto";
import {lstatSync,readFileSync} from "node:fs";
import path from "node:path";
import {createStagingPgTlsQuery,STAGING_DB_HOST} from "./staging-pg-tls-transport.mjs";

export const STAGING_PROJECT="mhodwvypfbxafamkrgsk";
const ACK="OFFLINE_STAGING_PREFLIGHT_ONLY";
const keys=["projectRef","ack","credentialDir","caSha256","psqlPath"];
const denied=()=>Object.freeze({schema:"eternyx.labs.host-preflight.v1",ready:false,offline:true,activationAuthorized:false,reason:"configuration-or-host-check-failed"});

export function preflightStagingHost(config){
 try{
  if(!config||typeof config!=="object"||Array.isArray(config)||
   Object.keys(config).length!==keys.length||!keys.every(k=>Object.hasOwn(config,k))||
   config.projectRef!==STAGING_PROJECT||config.ack!==ACK||
   process.platform!=="linux"||typeof process.getuid!=="function"||process.getuid()===0||
   typeof config.credentialDir!=="string"||!path.isAbsolute(config.credentialDir)||
   typeof config.caSha256!=="string"||!/^[a-f0-9]{64}$/.test(config.caSha256))return denied();
  const {credentialDir,caSha256,psqlPath}=config;
  // Constructor checks exact restricted pgpass, pinned CA, ownership, links,
  // trusted directory ancestry and root-owned executable. Never call query.
  createStagingPgTlsQuery({credentialDir,caSha256,psqlPath});
  if((lstatSync(credentialDir).mode&0o7777)!==0o700||
   (lstatSync(path.join(credentialDir,"pgpass")).mode&0o7777)!==0o600)return denied();
  const pem=readFileSync(path.join(credentialDir,"root.crt"));
  if(createHash("sha256").update(pem).digest("hex")!==caSha256)return denied();
  const source=pem.toString("utf8");
  const certs=source.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)??[];
  if(certs.length<1||certs.length>16||source.replace(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,"").trim()!=="")return denied();
  const now=Date.now();
  for(const cert of certs){
   const x=new X509Certificate(cert),from=Date.parse(x.validFrom),until=Date.parse(x.validTo);
   if(!x.ca||!Number.isFinite(from)||!Number.isFinite(until)||from>now||until<=now)return denied();
  }
  return Object.freeze({schema:"eternyx.labs.host-preflight.v1",ready:true,offline:true,
   projectRef:STAGING_PROJECT,host:STAGING_DB_HOST,activationAuthorized:false,
   checks:Object.freeze({nonRootLinux:true,restrictedCredentialFile:true,pinnedValidCa:true,trustedNativeClient:true}),
   unverified:Object.freeze(["host-enrollment","database-reachability","live-role-and-grants","auth-revocation","operator-approval"])});
 }catch{return denied();}
}
