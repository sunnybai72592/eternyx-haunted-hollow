import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {assessmentHandler,authorizedAssessmentCore,parseAssessmentRequest,safeAssessmentResult}
 from "../supabase/functions/_shared/ctf-http-assessment-contract.mjs";
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
const S="123e4567-e89b-42d3-a456-426614174001";
const token="rx_"+"a".repeat(64);
const answers={"authorization-denial":403,"unknown-resource":404,"method-restriction":405,
 "allowed-method":"GET","cache-policy":"no-store","content-sniffing":"nosniff"};
const submission={action:"submit",sessionId:S,accessToken:token,answers};
const grade={ok:true,sessionId:S,correct:5,total:6,submittedAt:"2026-11-28T16:00:00Z"};
const req=(body,headers={"content-type":"application/json"})=>new Request("https://example.invalid/assessment",{method:"POST",headers,body:JSON.stringify(body)});
const authenticate=(rpc,user={id:A,is_anonymous:false})=>async()=>({user,supabase:{rpc}});

test("source lock refuses activation even with both flags and never authenticates",async()=>{
 let calls=0;const handle=assessmentHandler(async()=>{calls++;throw Error("unexpected auth");},()=> "true");
 const result=await handle(req(submission));
 assert.equal(result.status,503);assert.equal(calls,0);assert.equal(result.headers.get("cache-control"),"no-store");
 assert.equal((await handle(new Request("https://example.invalid",{method:"GET"}))).status,405);
 assert.equal((await handle(new Request("https://example.invalid",{method:"OPTIONS"}))).status,204);
});
test("strict request allowlist, owner/score injection rejected",()=>{
 assert.ok(parseAssessmentRequest(submission));
 assert.ok(parseAssessmentRequest({action:"read",sessionId:S}));
 for(const x of [{...submission,userId:B},{...submission,score:6},{...submission,accessToken:"wrong"},
 {...submission,answers:{...answers,extra:1}},{...submission,answers:{...answers,"authorization-denial":"403"}},
 {action:"read",sessionId:S,userId:B},{action:"read",sessionId:"wrong"}])assert.equal(parseAssessmentRequest(x),null);
});
test("bounded bytes and media type rejected before any authentication",async()=>{
 let calls=0;const auth=async()=>{calls++;return {}};
 assert.equal((await authorizedAssessmentCore(req({...submission,extra:"x".repeat(600)}),auth)).status,413);
 assert.equal((await authorizedAssessmentCore(req(submission,{"content-type":"text/plain"}),auth)).status,415);
 assert.equal((await authorizedAssessmentCore(req({...submission,userId:B}),auth)).status,400);
 assert.equal(calls,0);
});
test("unverified or anonymous identity never reaches privileged RPC",async()=>{
 let calls=0;const rpc=()=>{calls++;throw Error("unexpected RPC")};
 for(const user of [null,{id:A,is_anonymous:true},{id:A},{id:"wrong",is_anonymous:false}]){
  assert.equal((await authorizedAssessmentCore(req(submission),authenticate(rpc,user))).status,401);
 }
 assert.equal(calls,0);
});
test("submit binds verified owner and hashes token, returns minimal grade",async()=>{
 const seen=[];const rpc=async(...args)=>{seen.push(args);return {data:grade,error:null}};
 const result=await authorizedAssessmentCore(req(submission),authenticate(rpc));
 assert.equal(result.status,200);assert.deepEqual(await result.json(),safeAssessmentResult(grade,S));
 assert.deepEqual(seen,[["ctf_http_submit_assessment",{p_user:A,p_session:S,
 p_grant_hash:createHash("sha256").update(token).digest("hex"),p_answers:answers}]]);
 assert.ok(!JSON.stringify(seen).includes(token));
});
test("read owner is verified identity, not caller-supplied user",async()=>{
 const rpc=async(name,p)=>{assert.equal(name,"ctf_http_read_assessment");assert.deepEqual(p,{p_user:B,p_session:S});return {data:{ok:false,reason:"unavailable"}}};
 const res=await authorizedAssessmentCore(req({action:"read",sessionId:S}),authenticate(rpc,{id:B,is_anonymous:false}));
 assert.equal(res.status,403);assert.deepEqual(await res.json(),{error:"Assessment unavailable for this session"});
});
test("fail closed for wrong result scope, unexpected fields, RPC error, duplicate submission",async()=>{
 for(const data of [{...grade,sessionId:B},{...grade,correct:7},{...grade,private:"secret"},
 {ok:false,reason:"unknown"},null]){
  assert.equal((await authorizedAssessmentCore(req(submission),authenticate(async()=>({data})))).status,503);
 }
 assert.equal((await authorizedAssessmentCore(req(submission),authenticate(async()=>({error:{message:"private"}})))).status,503);
 assert.equal((await authorizedAssessmentCore(req(submission),authenticate(async()=>({data:{ok:false,reason:"already_submitted"}})))).status,409);
});
