// Read-only inspection of a separately operator-prepared synthetic Linux probe.
// Never launch a service, write cgroups, run guest source, or authorize execution.
import {readFile,statfs,lstat,realpath} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import {inspectLocalMicrovmHost} from "../cyber-range/provider/microvm-host-preflight.mjs";
import {HOSTED_JOB_LIMITS} from "../../src/lib/developerHostedJob.mjs";
const CGROUP2_MAGIC=0x63677270;
const ROOT="/sys/fs/cgroup";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const fields=["Id","LoadState","ActiveState","SubState","MainPID","ControlGroup","Transient","Type","KillMode","SendSIGKILL","RuntimeMaxUSec","TimeoutStopUSec","Restart","OOMPolicy"];
const controls=["cpu.max","memory.max","memory.swap.max","memory.oom.group","pids.max","memory.current","pids.current","cpu.stat","cgroup.events"];
const denied=Object.freeze({executionAllowed:false,remoteAdapterConnected:false,hostIsolationVerified:false,providerBudgetVerified:false,budgetMicros:0,productionCertified:false});
function requireThat(ok,message){if(!ok)throw Error(message);}
function uint(raw){
 requireThat(typeof raw==="string"&&/^(0|[1-9][0-9]{0,15})$/.test(raw),"Invalid finite cgroup counter.");
 const n=Number(raw);requireThat(Number.isSafeInteger(n),"Unsafe cgroup counter.");return n;
}
function parsePairs(raw,separator){
 requireThat(typeof raw==="string"&&raw.length<=12000,"Invalid bounded host observation.");
 const out=Object.create(null);
 for(const line of raw.trim().split("\n")){
  const split=line.indexOf(separator);
  requireThat(split>0,"Malformed host observation.");
  const key=line.slice(0,split),value=line.slice(split+separator.length);
  requireThat(!Object.hasOwn(out,key)&&value.length>0,"Duplicate or empty host observation.");
  out[key]=value;
 }
 return out;
}
export function developerProbeIdentity(id){
 requireThat(typeof id==="string"&&UUID.test(id),"Canonical synthetic probe UUID required.");
 const unit="eternyx-developer-probe-"+id+".service";
 return {unit,cgroup:"/system.slice/"+unit};
}
export function parseDeveloperProbeUnit(id,raw){
 const identity=developerProbeIdentity(id),p=parsePairs(raw,"=");
 requireThat(Object.keys(p).length===fields.length&&fields.every(k=>Object.hasOwn(p,k)),"Incomplete or unexpected systemd properties.");
 requireThat(p.Id===identity.unit&&p.ControlGroup===identity.cgroup&&p.LoadState==="loaded"&&p.ActiveState==="active"&&p.SubState==="running"&&p.Transient==="yes"&&p.Type==="exec","Dedicated running synthetic probe identity not verified.");
 requireThat(p.KillMode==="control-group"&&p.SendSIGKILL==="yes"&&p.Restart==="no"&&p.OOMPolicy==="kill","Probe supervisor termination policy refused.");
 requireThat(["10s","10000000","10000000us"].includes(p.RuntimeMaxUSec)&&["1s","1000000","1000000us"].includes(p.TimeoutStopUSec),"Probe watchdog or stop deadline refused.");
 const pid=uint(p.MainPID);requireThat(pid>1&&pid<=2147483647,"Invalid probe process identity.");
 return {pid,...identity};
}
export function evaluateDeveloperProbeControls(values){
 requireThat(values&&typeof values==="object"&&Object.keys(values).length===controls.length&&controls.every(k=>typeof values[k]==="string"),"Incomplete probe cgroup controls.");
 const cpu=values["cpu.max"].trim().split(/\s+/);
 requireThat(cpu.length===2,"CPU bandwidth limit unavailable.");
 const quota=uint(cpu[0]),period=uint(cpu[1]);
 requireThat(quota>0&&period>=1000&&period<=1000000&&quota<=period*HOSTED_JOB_LIMITS.vcpus,"CPU bandwidth ceiling refused.");
 const memory=uint(values["memory.max"].trim()),processes=uint(values["pids.max"].trim());
 requireThat(memory>0&&memory<=HOSTED_JOB_LIMITS.memoryMiB*1048576&&processes>0&&processes<=HOSTED_JOB_LIMITS.maxProcesses,"Memory or process ceiling refused.");
 requireThat(values["memory.swap.max"].trim()==="0"&&values["memory.oom.group"].trim()==="1","Swap or whole-group OOM policy refused.");
 const currentMemory=uint(values["memory.current"].trim()),currentProcesses=uint(values["pids.current"].trim());
 requireThat(currentMemory<=memory&&currentProcesses>0&&currentProcesses<=processes,"Probe usage outside configured ceiling.");
 const events=parsePairs(values["cgroup.events"]," "),usage=parsePairs(values["cpu.stat"]," ");
 requireThat(events.populated==="1"&&(!Object.hasOwn(events,"frozen")||events.frozen==="0"),"Probe cgroup is empty or frozen.");
 requireThat(uint(usage.usage_usec)<=HOSTED_JOB_LIMITS.cpuSeconds*1000000,"Observed CPU usage exceeds proposed total CPU budget.");
 return {cpuBandwidthCeilingObserved:true,memoryCeilingObserved:true,processCeilingObserved:true,swapDisabledObserved:true,groupOomKillObserved:true,cpuUsageWithinBudgetAtObservation:true,totalCpuBudgetEnforcementVerified:false};
}
export function verifyDeveloperProbeObservation(id,{unitBefore,unitAfter,processCgroup,cgroupValues}){
 const a=parseDeveloperProbeUnit(id,unitBefore),b=parseDeveloperProbeUnit(id,unitAfter);
 requireThat(a.pid===b.pid&&a.cgroup===b.cgroup&&processCgroup.trim()==="0::"+a.cgroup,"Probe process membership changed or is outside dedicated cgroup.");
 return {schema:"eternyx-developer-probe-observation-v1",syntheticProbeOnly:true,processMembershipObserved:true,watchdogConfigured:true,wholeGroupTerminationConfigured:true,...evaluateDeveloperProbeControls(cgroupValues),actualTimeoutVerified:false,actualTeardownVerified:false,networkIsolationVerified:false,storageIsolationVerified:false,outputLimitVerified:false,...denied};
}
async function boundedRead(path,max=12000){
 const raw=await readFile(path,"utf8");
 requireThat(raw.length<=max,"Host observation too large.");return raw;
}
async function available(fn){try{return !!(await fn());}catch{return false;}}
export async function inspectDeveloperHost(){
 const linux=process.platform==="linux";
 if(!linux)return {schema:"eternyx-developer-host-preflight-v1",linux:false,prerequisitesObserved:false,...denied};
 const caps=await inspectLocalMicrovmHost();
 const cgroup2=await available(async()=>Number((await statfs(ROOT)).type)===CGROUP2_MAGIC);
 const controllerSet=await boundedRead(ROOT+"/cgroup.controllers").catch(()=>"");
 const controllers=["cpu","memory","pids"].every(c=>controllerSet.trim().split(/\s+/).includes(c));
 const kvmDevice=await available(async()=>(await lstat("/dev/kvm")).isCharacterDevice());
 const systemd=await available(async()=>(await boundedRead("/proc/1/comm")).trim()==="systemd");
 const systemctl=await available(async()=>{const st=await lstat("/usr/bin/systemctl");return st.isFile()&&st.uid===0&&(st.mode&0o022)===0&&(st.mode&0o111)!==0;});
 const checks={linux:true,architectureSupported:caps.archSupported,kvmCharacterDevice:kvmDevice,kvmAccessible:caps.kvmReadWrite,cpuVirtualizationFlag:caps.cpuVirtAvailable,cgroup2Filesystem:cgroup2,requiredControllersPresent:controllers,systemdPidOne:systemd,systemctlExecutable:systemctl,firecrackerExecutable:caps.firecrackerExecutable,jailerExecutable:caps.jailerExecutable};
 return {schema:"eternyx-developer-host-preflight-v1",...checks,prerequisitesObserved:Object.values(checks).every(Boolean),developerImageVerified:false,...denied};
}
function show(unit){
 const result=spawnSync("/usr/bin/systemctl",["show","--no-pager",...fields.map(k=>"--property="+k),"--",unit],{shell:false,encoding:"utf8",timeout:2000,maxBuffer:16384,env:{PATH:"/usr/bin:/bin",LANG:"C",LC_ALL:"C"},stdio:["ignore","pipe","pipe"]});
 requireThat(!result.error&&result.status===0,"Read-only systemd inspection failed.");return result.stdout;
}
export async function inspectDeveloperProbe(id){
 requireThat(process.platform==="linux","Linux synthetic probe required.");
 const {unit,cgroup}=developerProbeIdentity(id);
 requireThat(Number((await statfs(ROOT)).type)===CGROUP2_MAGIC,"Expected real cgroup v2 filesystem.");
 const path=ROOT+cgroup;
 requireThat(await realpath(path)===path&&(await lstat(path)).isDirectory(),"Dedicated cgroup path not verified.");
 const before=show(unit),{pid}=parseDeveloperProbeUnit(id,before);
 const values=Object.fromEntries(await Promise.all(controls.map(async name=>[name,await boundedRead(path+"/"+name)])));
 const processCgroup=await boundedRead("/proc/"+pid+"/cgroup");
 const after=show(unit);
 return verifyDeveloperProbeObservation(id,{unitBefore:before,unitAfter:after,processCgroup,cgroupValues:values});
}
