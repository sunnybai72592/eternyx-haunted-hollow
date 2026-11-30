import test from "node:test";
import assert from "node:assert/strict";
import {saveRuntimePlan,loadRuntimePlan,deleteRuntimePlan,readRuntimePlans} from "../src/lib/developerRuntimePlanStorage.mjs";
import {validateRuntimeSuite} from "../src/lib/developerRuntimeSuite.mjs";
const steps=[{element:"field",kind:"set-text",expected:"PRIVATE_TEST_VALUE"},{element:"button",kind:"click-button",expected:""},{element:"output",kind:"text-equals",expected:"PRIVATE_EXPECTATION"}];
test("saved skeleton omits all values, preserves order and requires explicit re-entry",()=>{
 const raw=saveRuntimePlan("[]","project-a",steps,true);
 assert.doesNotMatch(raw,/PRIVATE|expected/);
 const plan=loadRuntimePlan(raw,"project-a");
 assert.deepEqual(plan.steps.map(r=>r.expected),[null,"",null]);
 assert.equal(plan.stopOnFailure,true);
 assert.throws(()=>validateRuntimeSuite(plan.steps));
 assert.doesNotThrow(()=>validateRuntimeSuite(plan.steps.map(r=>({...r,expected:r.expected??""}))));
 assert.equal(loadRuntimePlan(raw,"project-b"),null);
});
test("saved plan replacement and deletion preserve other projects and reject malformed storage",()=>{
 let raw=saveRuntimePlan("[]","a",steps,false);
 raw=saveRuntimePlan(raw,"b",steps,true);
 raw=saveRuntimePlan(raw,"a",steps,true);
 assert.equal(readRuntimePlans(raw).length,2);
 raw=deleteRuntimePlan(raw,"a");
 assert.equal(loadRuntimePlan(raw,"a"),null);
 assert.equal(loadRuntimePlan(raw,"b").stopOnFailure,true);
 assert.throws(()=>readRuntimePlans("not-json"));
 assert.throws(()=>saveRuntimePlan("[]","bad/id",steps,true));
 assert.throws(()=>saveRuntimePlan("[]","a",[{element:"#bad",kind:"exists"}],true));
 for(const id of ["c","d","e","f"])raw=saveRuntimePlan(raw,id,steps,false);
 assert.throws(()=>saveRuntimePlan(raw,"g",steps,false),/Five/);
});
