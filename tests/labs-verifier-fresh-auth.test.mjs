import test from "node:test";
import assert from "node:assert/strict";
import {runFresh,APPROVAL} from "../scripts/labs-verifier-fresh-auth.mjs";
const ref="mhodwvypfbxafamkrgsk",origin="https://"+ref+".supabase.co";
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
const S="123e4567-e89b-42d3-a456-426614174001",T="123e4567-e89b-42d3-a456-426614174002";
const now=1795953600;
const ea="fixture-a@example.invalid",eb="fixture-b@example.invalid",pa="synthetic-only-password-A",pb="synthetic-only-password-B";
const env={ETERNYX_LABS_STAGING_REF:ref,ETERNYX_LABS_PRODUCTION_REF:"wcncuarekaofmfurbtbh",
 ETERNYX_LABS_VERIFIER_CONSENT:APPROVAL,ETERNYX_LABS_STAGING_PUBLIC_KEY:"sb_publishable_"+"a".repeat(32),
 ETERNYX_LABS_TEST_EMAIL_A:ea,ETERNYX_LABS_TEST_EMAIL_B:eb,ETERNYX_LABS_TEST_PASSWORD_A:pa,ETERNYX_LABS_TEST_PASSWORD_B:pb};
const token=id=>["a".repeat(24),Buffer.from(JSON.stringify({iss:origin+"/auth/v1",sub:id,role:"authenticated",is_anonymous:false,exp:now+3600})).toString("base64url"),"c".repeat(44)].join(".");
const ta=token(A),tb=token(B);
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff",...extra}});
const row=id=>({id,challenge_pack:"http-basics-v1",status:"stopped",requested_at:"2026-11-28T00:00:00Z",updated_at:"2026-11-28T00:01:00Z",expires_at:"2026-11-28T00:15:00Z",started_at:null,finished_at:"2026-11-28T00:01:00Z"});
function mock(override=()=>undefined){
 const calls=[];
 return {calls,fetcher:async(url,opts)=>{
  const u=new URL(url);assert.equal(u.origin,origin);assert.equal(opts.redirect,"error");
  const body=opts.body?JSON.parse(opts.body):null;
  const auth=opts.headers.Authorization;
  const who=auth==="Bearer "+ta?"a":auth==="Bearer "+tb?"b":null;
  calls.push({path:u.pathname,opts,body});
  const changed=override({u,who,opts,body});if(changed)return changed;
  if(u.pathname==="/auth/v1/token"){
   const a=body.email===ea;assert.equal(body.password,a?pa:pb);
   return json({user:{id:a?A:B,email:body.email,is_anonymous:false},access_token:a?ta:tb});
  }
  if(u.pathname==="/auth/v1/user")return json({id:who==="a"?A:B,is_anonymous:false});
  if(u.pathname.endsWith("ctf-range-control"))return json({source:"authenticated_server",hostedAccessAvailable:false,sessions:[row(who==="a"?S:T)]});
  assert.ok(u.pathname.endsWith("ctf-range-access-check"));
  assert.ok([ta,tb].includes(opts.headers["x-range-user-jwt"]));
  assert.match(opts.headers["x-range-proxy-token"],/^[a-f0-9]{64}$/);
  assert.match(body.accessToken,/^rx_[a-f0-9]{64}$/);
  return json({authorized:false},503);
 }};
}
test("two real-login-shaped fixtures, six exact dormant checks, no secrets in receipt",async()=>{
 const m=mock(),result=await runFresh(env,m.fetcher,()=>now);
 assert.equal(m.calls.length,12);assert.equal(result.dormantVerifierProbes,6);
 assert.equal(result.validProxyCredentialVerified,false);assert.equal(result.activeGrantAuthorizationVerified,false);
 const probes=m.calls.filter(x=>x.path.endsWith("ctf-range-access-check"));
 assert.deepEqual(probes.map(x=>x.body.sessionId),[S,T,"ffffffff-ffff-4fff-8fff-ffffffffffff",T,S,"ffffffff-ffff-4fff-8fff-ffffffffffff"]);
 assert.equal(new Set(probes.map(x=>x.body.accessToken)).size,6);
 for(const value of [ta,tb,ea,eb,pa,pb,A,B,S,T,env.ETERNYX_LABS_STAGING_PUBLIC_KEY,...probes.map(x=>x.body.accessToken),probes[0].opts.headers["x-range-proxy-token"]])
  assert.ok(!JSON.stringify(result).includes(value));
});
test("target, approval, identity and active session fail closed before verifier probes",async()=>{
 for(const e of [{...env,ETERNYX_LABS_VERIFIER_CONSENT:"DENY"},{...env,ETERNYX_LABS_STAGING_REF:env.ETERNYX_LABS_PRODUCTION_REF}]){
  const m=mock();await assert.rejects(runFresh(e,m.fetcher,()=>now));assert.equal(m.calls.length,0);
 }
 for(const override of [
  x=>x.u.pathname==="/auth/v1/user"?json({id:B,is_anonymous:false}):undefined,
  x=>x.u.pathname.endsWith("ctf-range-control")?json({source:"authenticated_server",hostedAccessAvailable:false,sessions:[{...row(S),status:"running"}]}):undefined,
  x=>x.u.pathname.endsWith("ctf-range-control")?json({source:"authenticated_server",hostedAccessAvailable:false,sessions:[row(S)]}):undefined,
 ]){
  const m=mock(override);await assert.rejects(runFresh(env,m.fetcher,()=>now));
  assert.ok(!m.calls.some(x=>x.path.endsWith("ctf-range-access-check")));
 }
});
test("generic failure, active success, malformed lock and missing security header never pass",async()=>{
 for(const reply of [()=>json({authorized:false},403),()=>json({authorized:true},200),()=>json({authorized:false,extra:true},503),
  ()=>json({authorized:false},503,{"cache-control":"public"}),()=>json({authorized:false},503,{"x-content-type-options":"other"})]){
  const m=mock(x=>x.u.pathname.endsWith("ctf-range-access-check")?reply():undefined);
  await assert.rejects(runFresh(env,m.fetcher,()=>now),/labs_verifier_fresh_verifier_lock/);
 }
});
