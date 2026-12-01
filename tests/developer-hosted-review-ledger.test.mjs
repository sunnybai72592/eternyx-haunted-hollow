import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,createHash,sign,randomUUID} from "node:crypto";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {HostedReviewLedger,canonicalReviewApproval} from "../infrastructure/developer/hosted-review-ledger.mjs";
import {prepareHostedDeveloperJob} from "../src/lib/developerHostedJob.mjs";
const {privateKey,publicKey}=generateKeyPairSync("ed25519");
const pin=createHash("sha256").update(publicKey.export({format:"der",type:"spki"})).digest("hex");
const pem=publicKey.export({format:"pem",type:"spki"});
const owner=randomUUID(),outsider=randomUUID();
const project={id:"p",name:"Synthetic",files:[{name:"main.js",content:"console.log(42)"}]};
const start=Date.UTC(2026,0,1,0,0);
let now=start;
const options=databasePath=>({databasePath,publicKeyPem:pem,trustedFingerprint:pin,clock:()=>now});
function signed(approval){return sign(null,canonicalReviewApproval(approval),privateKey).toString("base64url");}
async function fixture(id=randomUUID(),who=owner){
 const raw=await prepareHostedDeveloperJob(project,"main.js",id);
 const approval={schema:"eternyx-developer-review-approval-v1",action:"reserve",environment:"staging-offline",ownerId:who,requestId:id,packetSha256:createHash("sha256").update(raw).digest("hex"),issuedAt:now,expiresAt:now+60000};
 return {raw,approval,signature:signed(approval)};
}
const reserve=(db,f)=>db.reserve(f.raw,f.approval,f.signature);
test("durable review reservations survive reopen, deny cross-owner cancellation and replay",async()=>{
 now=start;
 const dir=mkdtempSync(join(tmpdir(),"eternyx-review-")),path=join(dir,"ledger.sqlite");
 let a,b;
 try{
  a=new HostedReviewLedger(options(path));const f=await fixture();
  assert.equal((await reserve(a,f)).executionAllowed,false);
  a.close();a=null;
  b=new HostedReviewLedger(options(path));
  await assert.rejects(()=>reserve(b,f),/replay/);
  const cancel={...f.approval,action:"cancel",ownerId:outsider};
  assert.throws(()=>b.cancel(cancel,signed(cancel)),/Cancellation refused/);
  cancel.ownerId=owner;assert.equal(b.cancel(cancel,signed(cancel)).status,"cancelled");
  assert.throws(()=>b.cancel(cancel,signed(cancel)),/Cancellation refused/);
  await assert.rejects(()=>reserve(b,f),/replay/);
  assert.deepEqual(b.summary().counts,{reserved:0,cancelled:1,expired:0});
 }finally{a?.close();b?.close();rmSync(dir,{recursive:true,force:true});}
});
test("atomic owner limits, expiry, signature binding and clock rollback",async()=>{
 now=start;
 const db=new HostedReviewLedger(options(":memory:"));
 try{
  const f=await fixture(),g=await fixture();
  await reserve(db,f);
  await assert.rejects(()=>reserve(db,g),/quota/);
  const foreign=await fixture(undefined,outsider);
  await assert.rejects(()=>db.reserve(foreign.raw,{...foreign.approval,ownerId:owner},foreign.signature),/signature/);
  await assert.rejects(()=>db.reserve(foreign.raw,f.approval,f.signature),/exact job/);
  await reserve(db,foreign);
  now+=60000;assert.equal(db.summary().counts.expired,2);
  await assert.rejects(()=>reserve(db,g),/expired/);
  const second=await fixture();await reserve(db,second);
  now+=60000;const third=await fixture();await reserve(db,third);
  now+=60000;const fourth=await fixture();await assert.rejects(()=>reserve(db,fourth),/quota/);
  now--;assert.throws(()=>db.summary(),/backwards/);
 }finally{db.close();}
});

test("rejected replay commits expiry and clock watermark across database reopen",async()=>{
 now=start;
 const dir=mkdtempSync(join(tmpdir(),"eternyx-review-clock-")),path=join(dir,"ledger.sqlite");
 let a,b;
 try{
  a=new HostedReviewLedger(options(path));
  const f=await fixture();await reserve(a,f);
  now+=60000;
  const renewed={...f.approval,issuedAt:now,expiresAt:now+60000};
  await assert.rejects(()=>a.reserve(f.raw,renewed,signed(renewed)),/replay/);
  a.close();a=null;
  b=new HostedReviewLedger(options(path));
  now--;assert.throws(()=>b.summary(),/backwards/);
  now++;assert.deepEqual(b.summary().counts,{reserved:0,cancelled:0,expired:1});
  await assert.rejects(()=>b.reserve(f.raw,renewed,signed(renewed)),/replay/);
 }finally{a?.close();b?.close();rmSync(dir,{recursive:true,force:true});}
});
