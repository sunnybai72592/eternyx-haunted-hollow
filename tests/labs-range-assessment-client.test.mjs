import test from "node:test";
import assert from "node:assert/strict";
import {assessmentAvailability,QUESTIONS,completeAnswers,parseGrade,parseGrant,submitAssessment,readAssessment} from "../src/lib/eternyxRangeAssessmentClient.mjs";
const S="123e4567-e89b-42d3-a456-426614174001",B="123e4567-e89b-42d3-a456-426614174002";
const now=Date.parse("2026-11-28T12:00:00Z"),expiry=now+90000;
const answers=Object.fromEntries(QUESTIONS.map(q=>[q.key,q.options[0]]));
const grade={sessionId:S,correct:5,total:6,submittedAt:new Date(now).toISOString()};
const grant={granted:true,sessionId:S,accessToken:"rx_"+"a".repeat(64),expiresAt:new Date(now+30000).toISOString(),tokenType:"Bearer",scope:"single-lab-session",hostedTargetUrl:null};
test("hard dormant client gate, even with advertised capability",()=>{
 const session={id:S,challenge_pack:"http-basics-v1",status:"running",started_at:new Date(now).toISOString(),expires_at:new Date(expiry).toISOString()};
 assert.deepEqual(assessmentAvailability({assessmentAvailable:true,providerOnline:true,hostedAccessAvailable:true},session,now),{read:false,submit:false});
});
test("six exact answers only",()=>{
 assert.equal(QUESTIONS.length,6);assert.ok(completeAnswers(answers));
 for(const x of [{},{...answers,score:6},{...answers,"authorization-denial":"200"}])assert.equal(completeAnswers(x),false);
});
test("foreign or malformed grade cannot render",()=>{
 assert.deepEqual(parseGrade(grade,S),grade);
 for(const x of [{...grade,sessionId:B},{...grade,correct:7},{...grade,rawAnswers:answers},{...grade,submittedAt:"bad"}])assert.throws(()=>parseGrade(x,S));
});
test("short-lived bound grant only, no target URL",()=>{
 assert.equal(parseGrant(grant,S,now,expiry),grant.accessToken);
 for(const x of [{...grant,sessionId:B},{...grant,expiresAt:new Date(now).toISOString()},{...grant,expiresAt:new Date(now+61000).toISOString()},{...grant,hostedTargetUrl:"https://example.invalid"}])assert.throws(()=>parseGrant(x,S,now,expiry));
 assert.throws(()=>parseGrant(grant,S,now,now+1000));
});
test("one explicit grant issuance and one submission, no client score",async()=>{
 const calls=[];const invoke=async(name,body)=>{calls.push([name,body]);return name==="ctf-range-access"?grant:grade};
 assert.deepEqual(await submitAssessment({sessionId:S,answers,invoke,isCurrent:()=>true,clock:()=>now,sessionExpiry:expiry}),grade);
 assert.deepEqual(calls,[["ctf-range-access",{action:"issue",sessionId:S}],["ctf-range-assessment",{action:"submit",sessionId:S,accessToken:grant.accessToken,answers}]]);
});
test("owner switch after grant or during grade discards stale work",async()=>{
 let current=true,calls=0;
 const invoke=async()=>{calls++;current=false;return grant};
 await assert.rejects(submitAssessment({sessionId:S,answers,invoke,isCurrent:()=>current,clock:()=>now,sessionExpiry:expiry}));
 assert.equal(calls,1);
 current=true;
 await assert.rejects(readAssessment({sessionId:S,invoke:async()=>{current=false;return grade},isCurrent:()=>current}));
});
test("failed submission is not automatically retried",async()=>{
 let calls=0;
 await assert.rejects(submitAssessment({sessionId:S,answers,invoke:async()=>{calls++;if(calls===1)return grant;throw Error("transport");},isCurrent:()=>true,clock:()=>now,sessionExpiry:expiry}));
 assert.equal(calls,2);
});
