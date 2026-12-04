import test from "node:test";
import assert from "node:assert/strict";
import {createRuntimeFencedVerifier,isRuntimeFencedVerifierFor} from "../infrastructure/cyber-range/ingress/runtime-fenced-verifier.mjs";
import {createRevocableStagingVerifier} from "../infrastructure/cyber-range/ingress/staging-credential-lifecycle.mjs";
const S="123e4567-e89b-42d3-a456-426614174001",A="11111111-1111-4111-8111-111111111111",F="22222222-2222-4222-8222-222222222222";
const grant="rx_"+"a".repeat(64),jwt=Array(3).fill("x".repeat(32)).join(".");
const binding={sessionId:S,workerOwner:"operator-ci",workerFence:F,instanceRef:"cr-"+S.replaceAll("-","")};
const auth=async()=>({id:A,is_anonymous:false});
test("revocation during Auth denies immediately, aborts signal and never reaches database",async()=>{
 const c=new AbortController();let release,entered,observed,calls=0;
 const start=new Promise(r=>{entered=r;}),pending=new Promise(r=>{release=r;});
 const v=createRuntimeFencedVerifier({binding,lifecycle:{signal:c.signal,isCurrent:()=>true},
  authenticate:async(_,s)=>{observed=s;entered();return pending;},checkRuntimeGrant:async()=>{calls++;return true;}});
 assert.ok(isRuntimeFencedVerifierFor(v,S));
 const result=v.check(S,grant,jwt);await start;c.abort();
 assert.equal(await result,false);assert.equal(observed.aborted,true);
 release({id:A,is_anonymous:false});await new Promise(r=>setImmediate(r));
 assert.equal(calls,0);assert.equal(await v.check(S,grant,jwt),false);
});
test("revocation during database or changed local gate cannot return late approval",async()=>{
 const c=new AbortController();let release,entered,observed;
 const start=new Promise(r=>{entered=r;}),pending=new Promise(r=>{release=r;});
 const v=createRuntimeFencedVerifier({binding,authenticate:auth,lifecycle:{signal:c.signal,isCurrent:()=>true},
  checkRuntimeGrant:async(_,s)=>{observed=s;entered();return pending;}});
 const result=v.check(S,grant,jwt);await start;c.abort();assert.equal(await result,false);
 assert.equal(observed.aborted,true);release(true);
 let current=true;
 const x=createRuntimeFencedVerifier({binding,authenticate:auth,lifecycle:{signal:new AbortController().signal,isCurrent:()=>current},
  checkRuntimeGrant:async()=>{current=false;return true;}});
 assert.equal(await x.check(S,grant,jwt),false);
});
test("unconfigured staging lifecycle and invalid runtime lifecycle are refused",()=>{
 for(const o of [undefined,null,{}, {lifetimeSeconds:901}])assert.throws(()=>createRevocableStagingVerifier(o),/lifecycle refused/);
 assert.throws(()=>createRuntimeFencedVerifier({binding,authenticate:auth,checkRuntimeGrant:async()=>true,lifecycle:{signal:{},isCurrent:()=>true}}));
});
