import test from "node:test";
import assert from "node:assert/strict";
import {developerProbeIdentity,verifyDeveloperProbeObservation,evaluateDeveloperProbeControls} from "../infrastructure/developer/host-inspection.mjs";
const id="11111111-1111-4111-8111-111111111111";
const {unit,cgroup}=developerProbeIdentity(id);
const properties={Id:unit,LoadState:"loaded",ActiveState:"active",SubState:"running",MainPID:"42",ControlGroup:cgroup,Transient:"yes",Type:"exec",KillMode:"control-group",SendSIGKILL:"yes",RuntimeMaxUSec:"10s",TimeoutStopUSec:"1s",Restart:"no",OOMPolicy:"kill"};
const show=(patch={})=>Object.entries({...properties,...patch}).map(([k,v])=>k+"="+v).join("\n");
const values={"cpu.max":"100000 100000\n","memory.max":"134217728\n","memory.swap.max":"0\n","memory.oom.group":"1\n","pids.max":"16\n","memory.current":"1048576\n","pids.current":"2\n","cpu.stat":"usage_usec 100000\nuser_usec 80000\nsystem_usec 20000\n","cgroup.events":"populated 1\nfrozen 0\n"};
const observation={unitBefore:show(),unitAfter:show(),processCgroup:"0::"+cgroup+"\n",cgroupValues:values};
test("valid synthetic controls never confer execution or host certification",()=>{
 const result=verifyDeveloperProbeObservation(id,observation);
 assert.equal(result.cpuBandwidthCeilingObserved,true);
 assert.equal(result.watchdogConfigured,true);
 for(const key of ["executionAllowed","hostIsolationVerified","actualTimeoutVerified","actualTeardownVerified","totalCpuBudgetEnforcementVerified","networkIsolationVerified","productionCertified"])assert.equal(result[key],false);
 assert.equal(result.budgetMicros,0);
 assert.doesNotMatch(JSON.stringify(result),/11111111|system\.slice|MainPID/);
});
test("unbounded, excessive and malformed cgroup settings refuse",()=>{
 for(const patch of [{"cpu.max":"max 100000"},{"cpu.max":"200000 100000"},{"memory.max":"max"},{"memory.max":"134217729"},{"memory.swap.max":"1"},{"memory.oom.group":"0"},{"pids.max":"17"},{"pids.current":"0"},{"cpu.stat":"usage_usec 5000001"},{"cgroup.events":"populated 0"},{"cgroup.events":"populated 1\npopulated 1"}])assert.throws(()=>evaluateDeveloperProbeControls({...values,...patch}));
 assert.throws(()=>evaluateDeveloperProbeControls({...values,extra:"1"}));
});
test("changed unit, wrong process membership and weak watchdog refuse",()=>{
 for(const patch of [{unitAfter:show({MainPID:"43"})},{unitBefore:show({ControlGroup:"/system.slice/other.service"})},{unitBefore:show({RuntimeMaxUSec:"infinity"})},{unitBefore:show({KillMode:"process"})},{unitBefore:show({Restart:"always"})},{unitBefore:show({OOMPolicy:"continue"})},{processCgroup:"0::/wrong"},{unitBefore:show()+"\nMainPID=42"}])assert.throws(()=>verifyDeveloperProbeObservation(id,{...observation,...patch}));
 assert.throws(()=>developerProbeIdentity("../other"));
});
