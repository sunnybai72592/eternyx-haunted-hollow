import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {readModelHeader,checkPngHeader,makePlan,validatePlan,checkReceipt,verifyPlayback,sha256,modelKinds} from "../src/lib/ai/local-video-research.mjs";
if(!globalThis.crypto)Object.defineProperty(globalThis,"crypto",{value:webcrypto});
const hash="a".repeat(64);
const header=version=>JSON.stringify({version,kind:modelKinds[version],shape:[960,192,256,3],fps:16,tags:["left","right"]});
test("only supported native checkpoint headers and PNG dimensions",()=>{
  for(const version of [40,41,42,43,44])assert.equal(readModelHeader(header(version)),version);
  for(const bad of ["{}",header(45),header(44).replace("960","480")])assert.throws(()=>readModelHeader(bad));
  const b=new Uint8Array(33);b.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
  const v=new DataView(b.buffer);v.setUint32(16,256);v.setUint32(20,192);b[24]=8;b[25]=2;
  checkPngHeader(b.buffer);v.setUint32(16,128);assert.throws(()=>checkPngHeader(b.buffer));
});
test("exact path-free approved plans, receipt binding, actual digest checks",async()=>{
  const bytes=new Uint8Array([0,0,0,12,102,116,121,112,0,0,0,0]).buffer;
  const p=makePlan(44,hash,hash,16,"right",true);
  for(const change of [{seconds:17},{tag:"../x"},{rights_attested:false},{command:"x"},{model_version:45},{model_sha256:"a"}])
    assert.throws(()=>validatePlan({...p,...change}));
  const r={schema:"eternyx-local-video-receipt-v45",plan:p,frames:256,fps:16,native_size:[256,192],playback_size:[512,384],
    native_sha256:hash,playback_sha256:await sha256(bytes),raw_sha256:hash,first_frame_sha256:hash,native_rgb_verified:true,local_only:true};
  const parsed=checkReceipt(JSON.stringify(r),p);await verifyPlayback(bytes,parsed);
  assert.throws(()=>checkReceipt(JSON.stringify(r),{...p,seconds:30}));
  assert.throws(()=>checkReceipt(JSON.stringify({...r,native_rgb_verified:false}),p));
  new Uint8Array(bytes)[11]=1;await assert.rejects(verifyPlayback(bytes,parsed));
});
