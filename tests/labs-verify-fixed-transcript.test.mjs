import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {inspectTranscript} from "../scripts/labs-verify-fixed-transcript.mjs";
const rows=[["200 OK",'{"status":"ready"}'],["200 OK",'{"role":"learner","data":"synthetic"}'],
 ["403 Forbidden",'{"error":"forbidden"}'],["404 Not Found",'{"error":"not_found"}'],["405 Method Not Allowed",'{"error":"method_not_allowed"}']];
const bytes=rows.map(([status,body],i)=>Buffer.from("HTTP/1.1 "+status+"\r\nContent-Type: application/json\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n"+(i===4?"Allow: GET\r\n":"")+"Content-Length: "+Buffer.byteLength(body)+"\r\n\r\n"+body));
const sha=x=>createHash("sha256").update(x).digest("hex");
const fixture=()=>({schema:"eternyx-fixed-transcript-handoff-v1",bundleSha:"a".repeat(64),responses:bytes.map(x=>x.toString("base64")),responseSha256:bytes.map(sha),ownedResourcesCleaned:true,diagnosticOnly:true});
const handoff=v=>"ETERNYX_FIXED_TRANSCRIPT "+JSON.stringify(v);
test("fixed bytes reach actual Ed25519 verifier without claims of learner or host acceptance",()=>{
 const v=inspectTranscript("diagnostic boot log\n"+handoff(fixture())+"\n");
 assert.equal(v.exactResponseBytesVerified,5);assert.equal(v.ephemeralSignatureRoundTripVerified,true);
 assert.equal(v.crossSessionReplayRejected,true);assert.equal(v.learnerBindingVerified,false);
 assert.equal(v.observationAdmitted,false);assert.equal(v.providerActivationAllowed,false);assert.equal(v.remoteCalls,0);
 assert.ok(!JSON.stringify(v).includes(fixture().responses[0]));
});
test("reject duplicate, incomplete, oversized or trailing handoffs",()=>{
 const x=handoff(fixture());
 for(const s of ["",x+"\n"+x,x+"\nextra","x".repeat(65537),handoff({...fixture(),ownedResourcesCleaned:false}),handoff({...fixture(),diagnosticOnly:false})])assert.throws(()=>inspectTranscript(s));
});
test("reject altered response even with recomputed digest and reject raw digest drift",()=>{
 const v=fixture(),changed=Buffer.from(bytes[1].toString().replace("learner","manager"));
 v.responses[1]=changed.toString("base64");v.responseSha256[1]=sha(changed);
 assert.throws(()=>inspectTranscript(handoff(v)));
 assert.throws(()=>inspectTranscript(handoff({...fixture(),responseSha256:Array(5).fill("f".repeat(64))})));
});

test("dedicated operator pin must match exact manifest digest; never upgrades host trust",()=>{
 const x=handoff(fixture());
 assert.equal(inspectTranscript(x).externalBundlePinMatched,false);
 const result=inspectTranscript(x,"a".repeat(64));
 assert.equal(result.externalBundlePinMatched,true);
 assert.equal(result.independentHostIdentityVerified,false);
 assert.equal(result.learnerBindingVerified,false);
 for(const pin of ["b".repeat(64),"bad",{},false])assert.throws(()=>inspectTranscript(x,pin));
});
