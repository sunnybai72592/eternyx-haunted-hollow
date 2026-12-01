// Operator-only synthetic systemd rehearsal. No user source, VM, cloud,
 // public listener, shell, or remotely callable execution path.
import {randomUUID} from "node:crypto";
import {spawnSync} from "node:child_process";
import {lstat,readFile,statfs} from "node:fs/promises";
import {setTimeout as delay} from "node:timers/promises";
import {developerProbeIdentity,inspectDeveloperProbe} from "./host-inspection.mjs";
export const WATCHDOG_APPROVAL="RUN_ONE_FIXED_LOCAL_SLEEP_PROBE";
export const EMERGENCY_APPROVAL="RUN_ONE_FIXED_LOCAL_EMERGENCY_STOP_PROBE";
const ROOT="/sys/fs/cgroup";
const fields=["Id","Description","LoadState","ActiveState","SubState","Transient","MainPID","ControlGroup","Result","ExecMainCode","ExecMainStatus","ExecMainStartTimestampMonotonic","ExecMainExitTimestampMonotonic"];
const fail=message=>{throw Error(message);};
function need(ok,message){if(!ok)fail(message);}
function exactUInt(x){need(typeof x==="string"&&/^(0|[1-9][0-9]{0,15})$/.test(x)&&Number.isSafeInteger(Number(x)),"Invalid monotonic counter.");return Number(x);}
export function watchdogSpec(id){
 const {unit,cgroup}=developerProbeIdentity(id);
 const description="ETERNYX fixed synthetic watchdog "+id;
 const properties=["RuntimeMaxSec=10s","TimeoutStopSec=1s","KillMode=control-group","SendSIGKILL=yes","Restart=no","OOMPolicy=kill","CPUQuota=100%","MemoryMax=134217728","MemorySwapMax=0","TasksMax=16","DynamicUser=yes","NoNewPrivileges=yes","PrivateNetwork=yes","PrivateTmp=yes","ProtectSystem=strict","ProtectHome=yes","CapabilityBoundingSet=","RestrictAddressFamilies=AF_UNIX","StandardOutput=null","StandardError=null"];
 return {unit,cgroup,description,argv:["--unit="+unit,"--description="+description,"--service-type=exec",...properties.map(p=>"--property="+p),"--","/usr/bin/sleep","60"]};
}
export function emergencySpec(id){
 const spec=watchdogSpec(id);
 const description="ETERNYX fixed synthetic emergency stop "+id;
 return {...spec,description,argv:spec.argv.map(arg=>arg==="--description="+spec.description?"--description="+description:arg)};
}
export function parseWatchdogState(raw){
 need(typeof raw==="string"&&raw.length<=12000,"Unbounded unit observation.");
 const p=Object.create(null);
 for(const line of raw.trim().split("\n")){
  const i=line.indexOf("="),key=line.slice(0,i);
  need(i>0&&fields.includes(key)&&!Object.hasOwn(p,key),"Malformed unit observation.");
  p[key]=line.slice(i+1);
 }
 need(fields.every(k=>Object.hasOwn(p,k)),"Incomplete unit observation.");
 return p;
}
export function verifyWatchdogOutcome(spec,raw,emptyCgroup){
 const p=parseWatchdogState(raw);
 need(p.Id===spec.unit&&p.Description===spec.description&&p.Transient==="yes"&&p.LoadState==="loaded"&&p.ActiveState==="failed"&&p.SubState==="failed"&&p.MainPID==="0"&&p.Result==="timeout","Actual watchdog timeout not established.");
 need(p.ControlGroup===""||p.ControlGroup===spec.cgroup,"Unexpected stopped cgroup.");
 need(p.ExecMainCode==="2"&&["15","9"].includes(p.ExecMainStatus),"Synthetic process was not terminated by signal.");
 const start=exactUInt(p.ExecMainStartTimestampMonotonic),end=exactUInt(p.ExecMainExitTimestampMonotonic);
 need(start>0&&end-start>=10000000&&end-start<=13000000,"Watchdog deadline outside acceptance window.");
 need(emptyCgroup===true,"Dedicated cgroup cleanup unverified.");
 return {actualTimeoutObserved:true,syntheticProcessTerminated:true,emptyCgroupObserved:true,elapsedMilliseconds:Math.floor((end-start)/1000)};
}
export function verifyEmergencyOutcome(spec,beforeRaw,afterRaw,emptyCgroup,observedMilliseconds){
 const before=parseWatchdogState(beforeRaw),after=parseWatchdogState(afterRaw);
 need(owns(spec,before)&&before.ActiveState==="active"&&before.SubState==="running"&&before.ControlGroup===spec.cgroup&&exactUInt(before.MainPID)>1,"Running synthetic stop target not established.");
 need(owns(spec,after)&&after.ActiveState==="failed"&&after.SubState==="failed"&&after.MainPID==="0"&&after.Result==="signal"&&after.ExecMainCode==="2"&&after.ExecMainStatus==="9","Explicit emergency SIGKILL outcome not established.");
 const start=exactUInt(before.ExecMainStartTimestampMonotonic),end=exactUInt(after.ExecMainExitTimestampMonotonic);
 need(start>0&&after.ExecMainStartTimestampMonotonic===before.ExecMainStartTimestampMonotonic&&end>start&&end-start<10000000,"Emergency stop must precede watchdog deadline on same invocation.");
 need(Number.isFinite(observedMilliseconds)&&observedMilliseconds>=0&&observedMilliseconds<=3000&&emptyCgroup===true,"Emergency stop observation or cleanup outside acceptance window.");
 return {explicitEmergencyStopObserved:true,syntheticProcessTerminated:true,emptyCgroupObserved:true,watchdogTimeoutNotUsed:true,stopObservationMilliseconds:Math.ceil(observedMilliseconds)};
}
function command(bin,args){
 const result=spawnSync(bin,args,{shell:false,encoding:"utf8",timeout:2500,maxBuffer:16384,env:{PATH:"/usr/bin:/bin",LANG:"C",LC_ALL:"C"},stdio:["ignore","pipe","pipe"]});
 need(!result.error&&result.status===0,"Trusted systemd operation failed.");return result.stdout;
}
function show(spec){return command("/usr/bin/systemctl",["show","--all","--no-pager",...fields.map(k=>"--property="+k),"--",spec.unit]);}
async function absent(path){try{await lstat(path);return false;}catch(e){if(e.code==="ENOENT")return true;throw e;}}
async function cgroupEmpty(spec){
 const path=ROOT+spec.cgroup;
 if(await absent(path))return true;
 const events=await readFile(path+"/cgroup.events","utf8");
 need(events.length<=4096,"Cgroup evidence too large.");
 return events.split("\n").filter(l=>l.startsWith("populated ")).join("")==="populated 0";
}
function owns(spec,p){
 return p.Id===spec.unit&&p.Description===spec.description&&p.LoadState==="loaded"&&p.Transient==="yes"&&(p.ControlGroup===""||p.ControlGroup===spec.cgroup);
}
export function verifyWatchdogGate(env,platform,uid){
 need(platform==="linux"&&uid===0&&env.ETERNYX_DEVELOPER_WATCHDOG_APPROVAL===WATCHDOG_APPROVAL&&env.ETERNYX_DEVELOPER_HOST_SCOPE==="DISPOSABLE_NONPRODUCTION_LOCAL_HOST","Explicit disposable local root-operator approval required.");
 need(!Object.hasOwn(env,"ETERNYX_DEVELOPER_REMOTE_EXECUTION"),"Remote execution gate must be absent.");
}
export function verifyEmergencyGate(env,platform,uid){
 need(platform==="linux"&&uid===0&&env.ETERNYX_DEVELOPER_EMERGENCY_APPROVAL===EMERGENCY_APPROVAL&&env.ETERNYX_DEVELOPER_HOST_SCOPE==="DISPOSABLE_NONPRODUCTION_LOCAL_HOST","Explicit disposable local emergency-stop approval required.");
 need(!Object.hasOwn(env,"ETERNYX_DEVELOPER_REMOTE_EXECUTION")&&!Object.hasOwn(env,"ETERNYX_DEVELOPER_WATCHDOG_APPROVAL"),"Other execution approvals must be absent.");
}
export async function runFixedWatchdogRehearsal(){
 verifyWatchdogGate(process.env,process.platform,process.getuid?.());
 return runRehearsal(false);
}
export async function runFixedEmergencyRehearsal(){
 verifyEmergencyGate(process.env,process.platform,process.getuid?.());
 return runRehearsal(true);
}
async function runRehearsal(emergency){
 need((await readFile("/proc/1/comm","utf8")).trim()==="systemd"&&Number((await statfs(ROOT)).type)===0x63677270,"Systemd and cgroup v2 required.");
 for(const path of ["/usr/bin/systemctl","/usr/bin/systemd-run","/usr/bin/sleep"]){
  const st=await lstat(path);need(st.isFile()&&st.uid===0&&(st.mode&0o022)===0&&(st.mode&0o111)!==0,"Expected trusted system executable unavailable.");
 }
 const id=randomUUID(),spec=emergency?emergencySpec(id):watchdogSpec(id);
 const initial=parseWatchdogState(show(spec));
 need(initial.Id===spec.unit&&initial.LoadState==="not-found"&&initial.MainPID==="0"&&await absent(ROOT+spec.cgroup),"Fresh synthetic unit not available.");
 let attempted=false,observed=null,cleaned=false;
 try{
  attempted=true;command("/usr/bin/systemd-run",spec.argv);
  const first=parseWatchdogState(show(spec));
  need(owns(spec,first)&&first.ActiveState==="active","Synthetic unit ownership not established.");
  const controls=await inspectDeveloperProbe(id);
  need(controls.processMembershipObserved&&controls.watchdogConfigured&&controls.memoryCeilingObserved,"Live probe controls unverified.");
  // Re-read the exact newly created unit immediately before the explicit
  // stop. Never accept a target from the caller or signal a numeric PID.
  let beforeRaw=null,stopStart=0;
  if(emergency){
   beforeRaw=show(spec);
   const p=parseWatchdogState(beforeRaw);
   need(owns(spec,p)&&p.ActiveState==="active"&&p.SubState==="running"&&p.ControlGroup===spec.cgroup&&exactUInt(p.MainPID)>1&&p.MainPID===first.MainPID&&p.ExecMainStartTimestampMonotonic===first.ExecMainStartTimestampMonotonic,"Synthetic emergency target changed.");
   stopStart=performance.now();
   command("/usr/bin/systemctl",["kill","--kill-whom=all","--signal=SIGKILL","--",spec.unit]);
  }
  const deadline=emergency?stopStart+3000:performance.now()+14000;
  while(performance.now()<deadline){
   const raw=show(spec),p=parseWatchdogState(raw);
   need(owns(spec,p),"Synthetic unit ownership changed.");
   if(p.ActiveState==="failed"){
    // Allow systemd to finish removing the process cgroup before review.
    for(let i=0;i<5&&!(await cgroupEmpty(spec));i++)await delay(100);
    const empty=await cgroupEmpty(spec);
    observed=emergency?verifyEmergencyOutcome(spec,beforeRaw,raw,empty,performance.now()-stopStart):verifyWatchdogOutcome(spec,raw,empty);break;
   }
   need(["active","deactivating"].includes(p.ActiveState),"Unexpected synthetic unit state.");
   await delay(100);
  }
  need(observed!==null,"No verified termination outcome in bounded observation window.");
 }finally{
  if(attempted){
   try{
    const state=parseWatchdogState(show(spec));
    if(owns(spec,state)){
     if(!["failed","inactive"].includes(state.ActiveState))command("/usr/bin/systemctl",["stop","--",spec.unit]);
     const stopped=parseWatchdogState(show(spec));
     if(owns(spec,stopped)&&stopped.ActiveState==="failed"&&stopped.MainPID==="0")command("/usr/bin/systemctl",["reset-failed","--",spec.unit]);
    }
    const final=parseWatchdogState(show(spec));
    cleaned=final.Id===spec.unit&&final.MainPID==="0"&&((final.LoadState==="not-found"&&final.ActiveState==="inactive")||(owns(spec,final)&&final.ActiveState==="inactive"))&&await cgroupEmpty(spec);
   }catch{cleaned=false;}
   if(!cleaned){process.stderr.write("Synthetic unit cleanup unconfirmed; operator must inspect "+spec.unit+" before retrying.\n");}
  }
 }
 need(cleaned&&observed!==null,"Synthetic rehearsal incomplete.");
 return {schema:emergency?"eternyx-developer-emergency-rehearsal-v1":"eternyx-developer-watchdog-rehearsal-v1",...observed,cleanupVerified:true,syntheticOnly:true,arbitraryCodeExecuted:false,emergencyStopIndependentlyTested:emergency,hostIsolationVerified:false,executionAllowed:false,budgetMicros:0,productionCertified:false};
}
