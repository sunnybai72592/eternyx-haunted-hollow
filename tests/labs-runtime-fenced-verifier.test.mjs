import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createRuntimeFencedVerifier} from "../infrastructure/cyber-range/ingress/runtime-fenced-verifier.mjs";
const S="123e4567-e89b-42d3-a456-426614174001",T="123e4567-e89b-42d3-a456-426614174002";
const A="11111111-1111-4111-8111-111111111111",F="22222222-2222-4222-8222-222222222222";
const grant="rx_"+"a".repeat(64),jwt=Array(3).fill("x".repeat(32)).join(".");
const bind=()=>({sessionId:S,workerOwner:"operator-ci",workerFence:F,instanceRef:"cr-"+S.replaceAll("-","")});
const auth=async()=>({id:A,is_anonymous:false});
test("runtime binding immutable, learner input cannot select owner, fence, instance or database operation",async()=>{
 const binding=bind();let calls=0;
 const v=createRuntimeFencedVerifier({binding,authenticate:async(value,signal)=>{assert.equal(value,jwt);assert.ok(!signal.aborted);return auth();},
  checkRuntimeGrant:async(params,signal)=>{
   calls++;assert.ok(!signal.aborted);assert.ok(Object.isFrozen(params));
   assert.deepEqual(params,{p_session:S,p_user:A,p_token_hash:createHash("sha256").update(grant).digest("hex"),p_worker_owner:"operator-ci",p_worker_fence:F,p_instance:"cr-"+S.replaceAll("-","")});
   assert.ok(!JSON.stringify(params).includes(jwt));return true;
  }});
 binding.workerFence=A;binding.sessionId=T;binding.workerOwner="other-worker";
 assert.equal(await v.check(T,grant,jwt),false);
 assert.equal(await v.check(S,"bad",jwt),false);
 assert.equal(await v.check(S,grant,"bad"),false);
 assert.equal(calls,0);
 assert.equal(await v.check(S,grant,jwt),true);
 assert.equal(await v.check(S,grant,jwt),true);
 assert.equal(calls,2);assert.ok(Object.isFrozen(v));
});
test("invalid trusted configuration rejected before verification",()=>{
 for(const binding of [null,{...bind(),url:"https://example.invalid"},{...bind(),workerFence:"bad"},{...bind(),workerOwner:"INVALID"},{...bind(),instanceRef:"cr-"+T.replaceAll("-","")}])
  assert.throws(()=>createRuntimeFencedVerifier({binding,authenticate:auth,checkRuntimeGrant:async()=>true}));
 assert.throws(()=>createRuntimeFencedVerifier({binding:bind(),authenticate:auth,checkRuntimeGrant:async()=>true,timeoutMs:3001}));
});
test("unknown identity, non-Boolean database response and failure are denied",async()=>{
 let calls=0;
 for(const identity of [null,{id:A},{id:A,is_anonymous:true},{id:"bad",is_anonymous:false}]){
  const v=createRuntimeFencedVerifier({binding:bind(),authenticate:async()=>identity,checkRuntimeGrant:async()=>{calls++;return true;}});
  assert.equal(await v.check(S,grant,jwt),false);
 }
 assert.equal(calls,0);
 for(const value of [false,null,1,{authorized:true},"true"]){
  const v=createRuntimeFencedVerifier({binding:bind(),authenticate:auth,checkRuntimeGrant:async()=>value});
  assert.equal(await v.check(S,grant,jwt),false);
 }
 const v=createRuntimeFencedVerifier({binding:bind(),authenticate:auth,checkRuntimeGrant:async()=>{throw Error("unavailable");}});
 assert.equal(await v.check(S,grant,jwt),false);
});
test("late Auth cannot reach database and late database approval cannot authorize",async()=>{
 let release,calls=0,signal;
 const pending=new Promise(resolve=>{release=resolve;});
 const v=createRuntimeFencedVerifier({binding:bind(),timeoutMs:20,authenticate:async(_,s)=>{signal=s;return pending;},checkRuntimeGrant:async()=>{calls++;return true;}});
 assert.equal(await v.check(S,grant,jwt),false);assert.equal(signal.aborted,true);
 release({id:A,is_anonymous:false});await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,0);
 let finish,started;
 const entered=new Promise(resolve=>{started=resolve;});
 const reply=new Promise(resolve=>{finish=resolve;});
 const late=createRuntimeFencedVerifier({binding:bind(),timeoutMs:100,authenticate:auth,checkRuntimeGrant:async(_,s)=>{signal=s;started();return reply;}});
 const result=late.check(S,grant,jwt);await entered;assert.equal(await result,false);assert.equal(signal.aborted,true);finish(true);
});
