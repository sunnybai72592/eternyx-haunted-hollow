// Shared preparation contract, not an executor or authorization token.
import {normalizeDeveloperProject} from "./developerProjectLab.mjs";
export const HOSTED_JOB_SCHEMA="eternyx-developer-node-job-v1";
export const HOSTED_JOB_MAX_BYTES=262144;
export const HOSTED_JOB_LIMITS=Object.freeze({vcpus:1,memoryMiB:128,wallSeconds:10,cpuSeconds:5,outputBytes:16384,temporaryMiB:16,maxProcesses:16,network:"deny-all",rootfs:"read-only",secrets:"none",packageInstall:false});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const SHA=/^[a-f0-9]{64}$/;
const encoder=new TextEncoder();
const bytes=s=>encoder.encode(s).length;
function exact(value,keys){
 return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).sort().join("\0")===keys.slice().sort().join("\0");
}
async function digest(value){
 if(!globalThis.crypto?.subtle)throw Error("SHA-256 unavailable.");
 return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(JSON.stringify(value)))),v=>v.toString(16).padStart(2,"0")).join("");
}
function canonical(request){
 if(!exact(request,["schema","requestId","runtime","entry","files","limits"])||request.schema!==HOSTED_JOB_SCHEMA||!UUID.test(request.requestId||"")||request.runtime!=="node-esm"||!Array.isArray(request.files)||!request.files.length||request.files.length>12)throw Error("Unsupported hosted job request.");
 if(!exact(request.limits,Object.keys(HOSTED_JOB_LIMITS))||Object.entries(HOSTED_JOB_LIMITS).some(([k,v])=>request.limits[k]!==v))throw Error("Runtime limits cannot be overridden.");
 const seen=new Set();
 let total=0;
 const files=request.files.map(f=>{
  if(!exact(f,["name","content"])||typeof f.name!=="string"||f.name.length>64||!/^[A-Za-z0-9][A-Za-z0-9_.-]*\.(?:js|json)$/.test(f.name)||f.name.includes("..")||f.name.toLowerCase()==="package.json"||f.name.toLowerCase()==="package-lock.json"||seen.has(f.name.toLowerCase())||typeof f.content!=="string"||f.content.includes("\0"))throw Error("Unsupported or duplicated job file.");
  const size=bytes(f.content);
  if(size>20000)throw Error("Job file exceeds 20,000 UTF-8 bytes.");
  total+=size;seen.add(f.name.toLowerCase());
  if(f.name.endsWith(".json")){try{JSON.parse(f.content);}catch{throw Error("Invalid JSON job file.");}}
  return {name:f.name,content:f.content};
 }).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
 if(total>90000)throw Error("Job source exceeds 90,000 UTF-8 bytes.");
 if(typeof request.entry!=="string"||!request.entry.endsWith(".js")||!files.some(f=>f.name===request.entry))throw Error("Select an exact JavaScript entry file.");
 return {schema:HOSTED_JOB_SCHEMA,requestId:request.requestId,runtime:"node-esm",entry:request.entry,files,limits:{...HOSTED_JOB_LIMITS}};
}
export async function prepareHostedDeveloperJob(project,entry,requestId){
 const valid=normalizeDeveloperProject(project);
 // Explicit selection: only JS/JSON source is packaged; no browser assets,
 // TS/React, package manifests or configuration from outside the project.
 const files=valid.files.filter(f=>/\.(?:js|json)$/.test(f.name));
 const request=canonical({schema:HOSTED_JOB_SCHEMA,requestId,runtime:"node-esm",entry,files,limits:HOSTED_JOB_LIMITS});
 const packet=JSON.stringify({request,sha256:await digest(request)});
 if(bytes(packet)>HOSTED_JOB_MAX_BYTES)throw Error("Job packet exceeds transport limit.");
 return packet;
}
export async function verifyHostedDeveloperJob(raw){
 if(typeof raw!=="string"||bytes(raw)>HOSTED_JOB_MAX_BYTES)throw Error("Job packet exceeds transport limit.");
 let packet;try{packet=JSON.parse(raw);}catch{throw Error("Invalid job JSON.");}
 if(!exact(packet,["request","sha256"])||typeof packet.sha256!=="string"||!SHA.test(packet.sha256))throw Error("Invalid job envelope.");
 const request=canonical(packet.request);
 if(await digest(request)!==packet.sha256)throw Error("Job checksum mismatch.");
 // A canonical envelope prevents ambiguous duplicate JSON keys, alternate
 // serializations and unknown fields from crossing an eventual trust boundary.
 if(JSON.stringify({request,sha256:packet.sha256})!==raw)throw Error("Noncanonical job envelope.");
 return request;
}
export async function reviewHostedDeveloperJob(raw){
 const request=await verifyHostedDeveloperJob(raw);
 return {schema:"eternyx-developer-job-review-v1",requestValidated:true,runtime:request.runtime,fileCount:request.files.length,sourceBytes:request.files.reduce((n,f)=>n+bytes(f.content),0),requestedLimits:{...HOSTED_JOB_LIMITS},executionAllowed:false,remoteAdapterConnected:false,resourceEnforcementVerified:false,budgetMicros:0,productionCertified:false,reason:"isolated_host_and_authoritative_admission_not_verified"};
}
