import test from "node:test";
import assert from "node:assert/strict";
import {runFresh,FRESH_APPROVAL,validate} from "../scripts/labs-assessment-fresh-auth.mjs";
const ref="mhodwvypfbxafamkrgsk",origin="https://"+ref+".supabase.co";
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
const S="123e4567-e89b-42d3-a456-426614174001",T="123e4567-e89b-42d3-a456-426614174002";
const ea="fixture-a@example.invalid",eb="fixture-b@example.invalid";
const pa="synthetic-only-password-A",pb="synthetic-only-password-B";
const now=1795953600;
const env={ETERNYX_LABS_STAGING_REF:ref,ETERNYX_LABS_PRODUCTION_REF:"wcncuarekaofmfurbtbh",
 ETERNYX_LABS_ASSESSMENT_FRESH_CONSENT:FRESH_APPROVAL,ETERNYX_LABS_STAGING_PUBLIC_KEY:"sb_publishable_"+"a".repeat(32),
 ETERNYX_LABS_TEST_EMAIL_A:ea,ETERNYX_LABS_TEST_PASSWORD_A:pa,ETERNYX_LABS_TEST_EMAIL_B:eb,ETERNYX_LABS_TEST_PASSWORD_B:pb};
const token=(id,extra={})=>["a".repeat(24),Buffer.from(JSON.stringify({iss:origin+"/auth/v1",sub:id,role:"authenticated",is_anonymous:false,exp:now+3600,...extra})).toString("base64url"),"c".repeat(44)].join(".");
const ta=token(A),tb=token(B);
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
const row=id=>({id,challenge_pack:"http-basics-v1",status:"stopped",requested_at:"2026-11-28T00:00:00Z",updated_at:"2026-11-28T00:01:00Z",expires_at:"2026-11-28T00:15:00Z",started_at:null,finished_at:"2026-11-28T00:01:00Z"});
function mock(override=()=>undefined){
 const calls=[];
 const fetcher=async(url,init)=>{
  const u=new URL(url);assert.equal(u.origin,origin);assert.equal(init.redirect,"error");
  const body=init.body?JSON.parse(init.body):null;
  const auth=init.headers.Authorization;
  const who=auth==="Bearer "+ta?"a":auth==="Bearer "+tb?"b":null;
  calls.push({path:u.pathname,method:init.method});
  const change=override({u,who,body,init});if(change)return change;
  if(u.pathname==="/auth/v1/token"){
   assert.equal(u.search,"?grant_type=password");
   assert.ok((body.email===ea&&body.password===pa)||(body.email===eb&&body.password===pb));
   const a=body.email===ea;
   return json({user:{id:a?A:B,email:body.email,is_anonymous:false},access_token:a?ta:tb,refresh_token:"fixture-only"});
  }
  if(u.pathname==="/auth/v1/user")return json({id:who==="a"?A:B,is_anonymous:false});
  if(u.pathname.endsWith("ctf-range-control"))return json({source:"authenticated_server",hostedAccessAvailable:false,sessions:[row(who==="a"?S:T)]});
  if(u.pathname.startsWith("/rest/"))return json({code:"42501"},403);
  assert.ok(u.pathname.endsWith("ctf-range-assessment"));
  if(!who)return json({message:"Invalid JWT"},401);
  if(init.method==="GET")return json({error:"Method not allowed"},405);
  assert.equal(body.action,"read");
  return json({error:"Assessment unavailable"},503);
 };
 return {calls,fetcher};
}
test("explicit approval, staging pin and distinct credentials fail before network",async()=>{
 for(const e of [{...env,ETERNYX_LABS_ASSESSMENT_FRESH_CONSENT:"no"},{...env,ETERNYX_LABS_STAGING_REF:env.ETERNYX_LABS_PRODUCTION_REF},{...env,ETERNYX_LABS_TEST_EMAIL_B:ea},{...env,ETERNYX_LABS_TEST_PASSWORD_B:pa}]){
  assert.throws(()=>validate(e));
  const m=mock();await assert.rejects(runFresh(e,m.fetcher,()=>now));assert.equal(m.calls.length,0);
 }
});
test("fresh sign-ins and twenty dormant probes compose without exposing credentials",async()=>{
 const m=mock();const report=await runFresh(env,m.fetcher,()=>now);
 assert.equal(report.ordinaryAuthSessionsCreated,2);assert.equal(report.accountsCreated,0);
 assert.equal(report.assessment.requests,20);assert.equal(m.calls.length,22);
 assert.equal(report.assessment.hostedLearnerAcceptanceVerified,false);
 assert.equal(report.assessment.populatedGradeIsolationVerified,false);
 for(const secret of [ea,eb,pa,pb,ta,tb,A,B,S,T,env.ETERNYX_LABS_STAGING_PUBLIC_KEY,"fixture-only"])assert.ok(!JSON.stringify(report).includes(secret));
});
test("failed login cannot proceed to assessment or retry",async()=>{
 const m=mock(({u})=>u.pathname==="/auth/v1/token"?json({error:"invalid_grant"},400):undefined);
 await assert.rejects(runFresh(env,m.fetcher,()=>now),/labs_auth_signin_denied/);assert.equal(m.calls.length,1);
});
test("wrong issuer, expired or privileged tokens rejected before probes",async()=>{
 for(const extra of [{iss:"https://example.invalid/auth/v1"},{exp:now-1},{role:"service_role"}]){
  const m=mock(({u})=>u.pathname==="/auth/v1/token"?json({user:{id:A,email:ea,is_anonymous:false},access_token:token(A,extra)}):undefined);
  await assert.rejects(runFresh(env,m.fetcher,()=>now),/labs_auth_invalid_token_scope/);assert.equal(m.calls.length,1);
 }
});
test("two successful logins are not sufficient if a fixture is missing",async()=>{
 const m=mock(({u})=>u.pathname.endsWith("ctf-range-control")?json({source:"authenticated_server",hostedAccessAvailable:false,sessions:[]}):undefined);
 await assert.rejects(runFresh(env,m.fetcher,()=>now),/labs_assessment_staging_owned_fixture_missing/);
 assert.ok(!m.calls.some(x=>x.path.endsWith("ctf-range-assessment")));
});
