/** Dormant staging-only composition. No listener, provisioning, deployment,
 * credential generation or network request at construction. Not wired to CLI.
 * The trusted operator must independently review and approve any live use.
 */
import {createHash} from "node:crypto";
import {lstatSync,readFileSync} from "node:fs";
import path from "node:path";
import {preflightStagingHost} from "./staging-host-preflight.mjs";
import {createStagingPgTlsQuery} from "./staging-pg-tls-transport.mjs";
import {createStagingAuthAdapter,createPrivateGrantAdapter} from "./staging-credentialed-verifier.mjs";
import {createRuntimeFencedVerifier} from "./runtime-fenced-verifier.mjs";

const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const deny=()=>{throw Error("Restricted staging credential lifecycle refused");};
function identity(s){return [s.dev,s.ino,s.mode,s.uid,s.gid,s.nlink,s.size,s.mtimeNs,s.ctimeNs].map(String).join(":");}
function fingerprint(file,max){
 const before=lstatSync(file,{bigint:true});
 if(!before.isFile()||before.nlink!==1n||before.size<1n||before.size>BigInt(max))deny();
 const bytes=readFileSync(file);
 if(bytes.length>max||identity(before)!==identity(lstatSync(file,{bigint:true})))deny();
 // Never return this credential-derived digest to callers or logs.
 return identity(before)+":"+createHash("sha256").update(bytes).digest("hex");
}
function snapshot(config){
 if(preflightStagingHost(config).ready!==true)deny();
 return [identity(lstatSync(config.credentialDir,{bigint:true})),
  fingerprint(path.join(config.credentialDir,"pgpass"),512),
  fingerprint(path.join(config.credentialDir,"root.crt"),65536),
  identity(lstatSync(config.psqlPath,{bigint:true}))].join("|");
}
export function createRevocableStagingVerifier(options){
 try{
  if(!exact(options,["preflight","binding","publishableKey","lifetimeSeconds"])||
   !Number.isInteger(options.lifetimeSeconds)||options.lifetimeSeconds<1||options.lifetimeSeconds>900||
   !exact(options.preflight,["projectRef","ack","credentialDir","caSha256","psqlPath"])||
   typeof options.preflight.psqlPath!=="string")deny();
  const config=Object.freeze({...options.preflight});
  const baseline=snapshot(config);
  const query=createStagingPgTlsQuery(config);
  const authenticate=createStagingAuthAdapter({publishableKey:options.publishableKey});
  const checkRuntimeGrant=createPrivateGrantAdapter({query});
  const controller=new AbortController();
  const duration=options.lifetimeSeconds*1000;
  const end=performance.now()+duration,wallEnd=Date.now()+duration;
  let reason=null,timer;
  const revoke=(why)=>{
   if(reason!==null)return;
   reason=why;clearTimeout(timer);controller.abort();
  };
  const isCurrent=()=>{
   if(reason!==null)return false;
   if(performance.now()>=end||Date.now()>=wallEnd){revoke("expired");return false;}
   try{if(snapshot(config)!==baseline){revoke("credential-or-host-changed");return false;}}
   catch{revoke("credential-or-host-changed");return false;}
   return !controller.signal.aborted;
  };
  const verifier=createRuntimeFencedVerifier({binding:options.binding,authenticate,checkRuntimeGrant,
   lifecycle:{signal:controller.signal,isCurrent}});
  timer=setTimeout(()=>revoke("expired"),duration);timer.unref();
  return Object.freeze({verifier,revoke:()=>revoke("operator-revoked"),
   status:()=>Object.freeze({current:isCurrent(),reason,activationAuthorized:false})});
 }catch{deny();}
}
