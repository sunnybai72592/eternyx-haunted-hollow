import test from "node:test";
import assert from "node:assert/strict";
import {appendRuntimeHistory,summarizeRuntimeHistory} from "../src/lib/developerRuntimeHistory.mjs";
const result=(status,second)=>[{kind:"exists",status,expected:"PRIVATE"},{kind:"text-equals",status:second,element:"secret-id"}];
test("runtime history compares adjacent definitive outcomes without input values",()=>{
 let history=appendRuntimeHistory([],result("passed","text-mismatch"),10,1);
 history=appendRuntimeHistory(history,result("missing","passed"),20,2);
 assert.deepEqual(summarizeRuntimeHistory(history),{runs:2,regressions:1,recoveries:1,comparable:2,passRate:50,definitiveOutcomes:4});
 assert.doesNotMatch(JSON.stringify(history),/PRIVATE|secret-id|expected/);
 history=appendRuntimeHistory(history,result("timeout","not-run"),30,3);
 assert.equal(summarizeRuntimeHistory(history).comparable,0);
 assert.equal(summarizeRuntimeHistory(history).passRate,50);
});
test("history is bounded, rejects cancelled runs and mismatched plans",()=>{
 let history=[];
 for(let i=0;i<12;i++)history=appendRuntimeHistory(history,result("passed","passed"),1,i);
 assert.equal(history.length,10);
 assert.equal(history[0].finishedAt,11);
 assert.throws(()=>appendRuntimeHistory(history,result("cancelled","not-run"),1,12));
 assert.throws(()=>appendRuntimeHistory(history,[{kind:"exists",status:"passed"}],1,12));
});
