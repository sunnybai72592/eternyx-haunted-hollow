#!/usr/bin/env node
// Local diagnostic bridge: no external keys, credentials, RPCs, listener,
// or real learner identity. Even valid output cannot activate hosted Labs.
import {createHash,generateKeyPairSync,randomBytes,randomUUID} from "node:crypto";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {transcriptDigest,createEvidence,verifyEvidence,publicKeyFingerprint} from "../infrastructure/cyber-range/provider/http-assessment-evidence.mjs";
const PREFIX="ETERNYX_FIXED_TRANSCRIPT ";
const HEX=/^[a-f0-9]{64}$/;
const require=(ok)=>{if(!ok)throw Error("Fixed transcript diagnostic rejected");};
const sha=x=>createHash("sha256").update(x).digest("hex");
export function inspectTranscript(text,reviewedBundleSha=null){
 require(reviewedBundleSha===null||(typeof reviewedBundleSha==="string"&&HEX.test(reviewedBundleSha)));
 require(typeof text==="string"&&Buffer.byteLength(text)<=65536);
 const lines=text.trimEnd().split("\n"),marked=lines.filter(x=>x.startsWith(PREFIX));
 require(marked.length===1&&lines.at(-1)===marked[0]);
 const v=JSON.parse(marked[0].slice(PREFIX.length));
 require(v&&Object.keys(v).length===6&&v.schema==="eternyx-fixed-transcript-handoff-v1"&&
  typeof v.bundleSha==="string"&&HEX.test(v.bundleSha)&&v.ownedResourcesCleaned===true&&v.diagnosticOnly===true&&
  Array.isArray(v.responses)&&v.responses.length===5&&Array.isArray(v.responseSha256)&&v.responseSha256.length===5);
 require(reviewedBundleSha===null||v.bundleSha===reviewedBundleSha);
 const responses=v.responses.map((x,i)=>{
  require(typeof x==="string"&&x.length<=1368&&/^[A-Za-z0-9+/]+={0,2}$/.test(x));
  const bytes=Buffer.from(x,"base64");
  require(bytes.length>0&&bytes.length<=1024&&bytes.toString("base64")===x&&sha(bytes)===v.responseSha256[i]);
  return bytes;
 });
 // These generated identities are explicitly not database or provider identities.
 const sessionId=randomUUID(),expected={userId:randomUUID(),sessionId,
  instanceRef:"diagnostic-"+sessionId,bundleSha:v.bundleSha,nonce:randomBytes(32).toString("hex")};
 const {privateKey,publicKey}=generateKeyPairSync("ed25519"),now=Date.now();
 const trustedFingerprint=publicKeyFingerprint(privateKey);
 const envelope=createEvidence({expected,responses,privateKey,now});
 const input={envelope,expected,responses,publicKey,trustedFingerprint,now};
 const args=verifyEvidence(input);
 require(args.p_transcript===transcriptDigest(expected,responses));
 let denied=false;try{verifyEvidence({...input,expected:{...expected,sessionId:randomUUID()}});}catch{denied=true;}
 require(denied);
 return {schema:"eternyx-fixed-transcript-diagnostic-v1",reviewedBundleSha256:v.bundleSha,
  externalBundlePinMatched:reviewedBundleSha!==null,
  exactResponseBytesVerified:5,ephemeralSignatureRoundTripVerified:true,crossSessionReplayRejected:true,
  diagnosticOnly:true,remoteCalls:0,independentHostIdentityVerified:false,learnerBindingVerified:false,
  observationAdmitted:false,serverGradeVerified:false,providerActivationAllowed:false,productionReleaseReady:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const args=process.argv.slice(2);
  require(args.length===0||(args.length===2&&args[0]==="--reviewed-bundle-sha"&&HEX.test(args[1])));
  const chunks=[];let size=0;
  for await(const chunk of process.stdin){size+=chunk.length;require(size<=65536);chunks.push(chunk);}
  console.log(JSON.stringify(inspectTranscript(Buffer.concat(chunks).toString("utf8"),args[1]??null),null,2));
 }catch{console.error("Fixed transcript diagnostic rejected; no evidence released.");process.exitCode=1;}
}
