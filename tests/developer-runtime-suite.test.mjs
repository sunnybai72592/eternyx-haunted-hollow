import test from "node:test";
import assert from "node:assert/strict";
import {executeRuntimeSuite,validateRuntimeSuite,exportRuntimeSuiteReport} from "../src/lib/developerRuntimeSuite.mjs";
const plan=[{element:"secret-id",kind:"exists",expected:""},{element:"result",kind:"text-equals",expected:"private value"},{element:"third",kind:"exists",expected:""}];
test("sequential suite stops on failure, reports unrun cases and omits input values",async()=>{
 const order=[],progress=[];
 const rows=await executeRuntimeSuite(plan,async check=>{order.push(check.element);return order.length===1?"passed":"text-mismatch";},()=>true,r=>progress.push(r),true);
 assert.deepEqual(order,["secret-id","result"]);
 assert.deepEqual(rows.map(r=>r.status),["passed","text-mismatch","not-run"]);
 assert.equal(progress.length,2);
 const report=exportRuntimeSuiteReport(rows);
 assert.doesNotMatch(report,/secret-id|private value|third/);
 assert.equal(JSON.parse(report).productionVerified,false);
});
test("cancelled session cannot run further checks or publish a late response",async()=>{
 let current=true,calls=0,updates=0;
 const rows=await executeRuntimeSuite(plan,async()=>{calls++;current=false;return "passed";},()=>current,()=>updates++);
 assert.equal(calls,1);assert.equal(updates,0);
 assert.deepEqual(rows.map(r=>r.status),["not-run","not-run","not-run"]);
 assert.throws(()=>validateRuntimeSuite(Array(11).fill(plan[0])));
 assert.throws(()=>validateRuntimeSuite([{element:"#bad",kind:"exists",expected:""}]));
});
