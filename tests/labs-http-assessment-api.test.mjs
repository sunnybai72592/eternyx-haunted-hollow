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

const bearer="Bearer "+"a".repeat(24)+"."+"b".repeat(60)+"."+"c".repeat(44);
const authedReq=(body=submission,method="POST")=>new Request("https://example.invalid/assessment",{
 method,headers:{"content-type":"application/json",authorization:bearer},
 ...(method==="POST"?{body:JSON.stringify(body)}:{})});
test("source lock refuses activation even with both flags after verified identity, zero RPCs",async()=>{
 let authCalls=0,rpcCalls=0;
 const handle=assessmentHandler(async()=>{authCalls++;return {user:{id:A,is_anonymous:false},supabase:{rpc:()=>{rpcCalls++;throw Error("unexpected RPC");}}};},()=> "true");
 const result=await handle(authedReq());
 assert.equal(result.status,503);assert.equal(authCalls,1);assert.equal(rpcCalls,0);
 assert.deepEqual(await result.json(),{error:"Assessment unavailable"});
 assert.equal(result.headers.get("cache-control"),"no-store");
 assert.equal((await handle(authedReq(submission,"GET"))).status,405);
 assert.equal((await handle(new Request("https://example.invalid",{method:"OPTIONS"}))).status,204);
 assert.equal(authCalls,2);assert.equal(rpcCalls,0);
});
test("missing or malformed credentials rejected before dormant response and before Auth lookup",async()=>{
 let calls=0;const handle=assessmentHandler(async()=>{calls++;throw Error("unexpected Auth");},()=> "true");
 for(const authorization of ["","Basic abc","Bearer abc","Bearer a.b.","Bearer "+"a".repeat(8192)]){
  const result=await handle(req(submission,{"content-type":"application/json",authorization}));
  assert.equal(result.status,401);assert.equal(result.headers.get("cache-control"),"no-store");
 }
 assert.equal((await handle(new Request("https://example.invalid"))).status,401);
 assert.equal(calls,0);
});
test("JWT-shaped invalid, anonymous or unverifiable identity denied even while dormant",async()=>{
 let rpcCalls=0;const rpc=()=>{rpcCalls++;throw Error("unexpected RPC");};
 for(const value of [null,{user:null,supabase:null},{user:{id:A,is_anonymous:true},supabase:{rpc}},
  {user:{id:A},supabase:{rpc}},{user:{id:"invalid",is_anonymous:false},supabase:{rpc}},
  {user:{id:A,is_anonymous:false},supabase:null}]){
  const handle=assessmentHandler(async()=>value,()=> "true");
  const result=await handle(authedReq());
  assert.equal(result.status,401);
  assert.deepEqual(await result.json(),{error:"Sign in to access your assessment"});
 }
 const result=await assessmentHandler(async()=>{throw Error("private failure");},()=> "true")(authedReq());
 assert.equal(result.status,401);assert.equal(rpcCalls,0);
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
