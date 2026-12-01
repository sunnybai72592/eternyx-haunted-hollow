import test from "node:test";
import assert from "node:assert/strict";
import {watchdogSpec,verifyWatchdogGate,verifyWatchdogOutcome,WATCHDOG_APPROVAL,emergencySpec,verifyEmergencyGate,verifyEmergencyOutcome,EMERGENCY_APPROVAL} from "../infrastructure/developer/watchdog-rehearsal.mjs";
const spec=watchdogSpec("11111111-1111-4111-8111-111111111111");
const state={Id:spec.unit,Description:spec.description,LoadState:"loaded",ActiveState:"failed",SubState:"failed",Transient:"yes",MainPID:"0",ControlGroup:"",Result:"timeout",ExecMainCode:"2",ExecMainStatus:"15",ExecMainStartTimestampMonotonic:"1000000",ExecMainExitTimestampMonotonic:"11100000"};
const show=(patch={})=>Object.entries({...state,...patch}).map(([k,v])=>k+"="+v).join("\n");
test("watchdog uses fixed sleep only and explicit local approval",()=>{
 assert.deepEqual(spec.argv.slice(-3),["--","/usr/bin/sleep","60"]);
 assert.ok(spec.argv.includes("--property=RuntimeMaxSec=10s"));
 assert.ok(spec.argv.includes("--property=DynamicUser=yes"));
 assert.ok(spec.argv.includes("--property=PrivateNetwork=yes"));
 const env={ETERNYX_DEVELOPER_WATCHDOG_APPROVAL:WATCHDOG_APPROVAL,ETERNYX_DEVELOPER_HOST_SCOPE:"DISPOSABLE_NONPRODUCTION_LOCAL_HOST"};
 assert.doesNotThrow(()=>verifyWatchdogGate(env,"linux",0));
 for(const [e,p,u] of [[{},"linux",0],[env,"win32",0],[env,"linux",1000],[{...env,ETERNYX_DEVELOPER_REMOTE_EXECUTION:"false"},"linux",0]])assert.throws(()=>verifyWatchdogGate(e,p,u));
 assert.throws(()=>watchdogSpec("../other"));
});
test("timeout evidence requires matching unit, real signal and empty cgroup",()=>{
 assert.equal(verifyWatchdogOutcome(spec,show(),true).elapsedMilliseconds,10100);
 for(const patch of [{Id:"other.service"},{Description:"other"},{MainPID:"42"},{Result:"success"},{ExecMainCode:"1"},{ExecMainStatus:"0"},{ExecMainExitTimestampMonotonic:"10999999"},{ExecMainExitTimestampMonotonic:"15000000"},{ControlGroup:"/wrong"},{Transient:"no"}])assert.throws(()=>verifyWatchdogOutcome(spec,show(patch),true));
 assert.throws(()=>verifyWatchdogOutcome(spec,show(),false));
 assert.throws(()=>verifyWatchdogOutcome(spec,show()+"\nMainPID=0",true));
});

test("separate emergency approval and immutable fixed command",()=>{
 const env={ETERNYX_DEVELOPER_EMERGENCY_APPROVAL:EMERGENCY_APPROVAL,ETERNYX_DEVELOPER_HOST_SCOPE:"DISPOSABLE_NONPRODUCTION_LOCAL_HOST"};
 assert.doesNotThrow(()=>verifyEmergencyGate(env,"linux",0));
 for(const [e,p,u] of [[{},"linux",0],[env,"linux",1000],[env,"win32",0],[{...env,ETERNYX_DEVELOPER_WATCHDOG_APPROVAL:WATCHDOG_APPROVAL},"linux",0],[{...env,ETERNYX_DEVELOPER_REMOTE_EXECUTION:"false"},"linux",0]])assert.throws(()=>verifyEmergencyGate(e,p,u));
 assert.throws(()=>verifyWatchdogGate(env,"linux",0));
 const s=emergencySpec("11111111-1111-4111-8111-111111111111");
 assert.deepEqual(s.argv.slice(-3),["--","/usr/bin/sleep","60"]);
 assert.notEqual(s.description,spec.description);
 assert.throws(()=>emergencySpec("../other"));
});
test("emergency evidence distinguishes signal from watchdog and preserves invocation identity",()=>{
 const s=emergencySpec("11111111-1111-4111-8111-111111111111");
 const before=show({Description:s.description,ActiveState:"active",SubState:"running",MainPID:"42",ControlGroup:s.cgroup,Result:"success",ExecMainCode:"0",ExecMainStatus:"0",ExecMainExitTimestampMonotonic:"0"});
 const after=patch=>show({Description:s.description,Result:"signal",ExecMainStatus:"9",ExecMainExitTimestampMonotonic:"1500000",...patch});
 assert.equal(verifyEmergencyOutcome(s,before,after({}),true,180).explicitEmergencyStopObserved,true);
 for(const patch of [{Result:"timeout"},{ExecMainStatus:"15"},{ExecMainCode:"1"},{MainPID:"42"},{Description:"other"},{ExecMainStartTimestampMonotonic:"1000001"},{ExecMainExitTimestampMonotonic:"11000000"},{ControlGroup:"/wrong"}])assert.throws(()=>verifyEmergencyOutcome(s,before,after(patch),true,180));
 assert.throws(()=>verifyEmergencyOutcome(s,before,after({}),false,180));
 assert.throws(()=>verifyEmergencyOutcome(s,before,after({}),true,3001));
 assert.throws(()=>verifyEmergencyOutcome(s,before.replace("MainPID=42","MainPID=0"),after({}),true,180));
});
