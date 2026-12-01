import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createStagingCredentialedVerifier,createStagingAuthAdapter,createPrivateGrantAdapter,STAGING_AUTH_ISSUER,STAGING_AUTH_USER_URL,PRIVATE_GRANT_SQL} from "../infrastructure/cyber-range/ingress/staging-credentialed-verifier.mjs";
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
const S="123e4567-e89b-42d3-a456-426614174001",F="123e4567-e89b-42d3-a456-426614174002";
const key="sb_publishable_"+"z".repeat(32),token="rx_"+"a".repeat(64);
const binding={sessionId:S,workerOwner:"operator-ci",workerFence:F,instanceRef:"cr-"+S.replaceAll("-","")};
const jwt=(overrides={})=>[Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url"),Buffer.from(JSON.stringify({iss:STAGING_AUTH_ISSUER,aud:"authenticated",role:"authenticated",sub:A,session_id:S,exp:Math.floor(Date.now()/1000)+120,...overrides})).toString("base64url"),"x".repeat(43)].join(".");
const response=(user={id:A,is_anonymous:false,role:"authenticated"})=>new Response(JSON.stringify(user),{headers:{"content-type":"application/json"}});
test("fixed Auth destination, verified identity and exact bound SQL parameters",async()=>{
 const identity=jwt();let calls=0,authCalls=0;
 const verifier=createStagingCredentialedVerifier({binding,publishableKey:key,
  fetcher:async(url,opts)=>{authCalls++;assert.equal(url,STAGING_AUTH_USER_URL);assert.equal(opts.redirect,"error");assert.equal(opts.cache,"no-store");assert.deepEqual(opts.headers,{apikey:key,authorization:"Bearer "+identity,accept:"application/json"});return response();},
  query:async(sql,args,signal)=>{calls++;assert.equal(sql,PRIVATE_GRANT_SQL);assert.ok(!signal.aborted);
   assert.deepEqual(args,[S,A,createHash("sha256").update(token).digest("hex"),binding.workerOwner,F,binding.instanceRef]);assert.ok(!JSON.stringify(args).includes(identity));return {rows:[{authorized:true}]};}});
 assert.equal(await verifier.check(S,token,identity),true);
 assert.equal(await verifier.check(B,token,identity),false);
 assert.equal(await verifier.check(S,token,identity),true);
 assert.equal(calls,2);assert.equal(authCalls,2);
});
test("reject invalid Auth claims, remote denial, anonymous and mismatched identities",async()=>{
 assert.throws(()=>createStagingAuthAdapter({publishableKey:"sb_secret_"+"a".repeat(32)}));
 let calls=0;
 const auth=createStagingAuthAdapter({publishableKey:key,fetcher:async()=>{calls++;return response();}});
 const signal=new AbortController().signal;
 for(const claims of [{iss:"https://example.invalid/auth/v1"},{aud:"service_role"},{role:"service_role"},{exp:1},{session_id:"bad"},{is_anonymous:true}])
  assert.equal(await auth(jwt(claims),signal),null);
 assert.equal(calls,0);
 for(const make of [()=>response({id:B,role:"authenticated",is_anonymous:false}),()=>response({id:A,role:"authenticated",is_anonymous:true}),()=>new Response("{}",{status:401}),()=>new Response("{}",{status:302,headers:{location:"https://example.invalid"}}),()=>new Response("x".repeat(32769),{headers:{"content-type":"application/json"}})]){
  const denied=createStagingAuthAdapter({publishableKey:key,fetcher:async()=>make()});
  assert.equal(await denied(jwt(),signal),null);
 }
});
test("strict DB Boolean and single result, no fallback on failure",async()=>{
 const p={p_session:S,p_user:A,p_token_hash:"a".repeat(64),p_worker_owner:binding.workerOwner,p_worker_fence:F,p_instance:binding.instanceRef};
 const signal=new AbortController().signal;
 for(const value of [{rows:[{authorized:"t"}]},{rows:[{authorized:1}]},{rows:[{authorized:true,extra:1}]},{rows:[]},{rows:[{authorized:true},{authorized:true}]},{rows:[{authorized:false}]}]){
  const adapter=createPrivateGrantAdapter({query:async()=>value});assert.equal(await adapter(p,signal),false);
 }
 const failing=createPrivateGrantAdapter({query:async()=>{throw Error("database unavailable");}});
 assert.equal(await failing(p,signal),false);
 let calls=0;const adapter=createPrivateGrantAdapter({query:async()=>{calls++;return {rows:[{authorized:true}]};}});
 assert.equal(await adapter({...p,p_worker_owner:"bad;DROP"},signal),false);
 assert.equal(await adapter({...p,p_instance:"other"},signal),false);
 assert.equal(calls,0);
});
