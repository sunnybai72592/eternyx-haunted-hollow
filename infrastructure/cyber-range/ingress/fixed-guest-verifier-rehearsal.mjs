/** Networkless synthetic child only. No real verifier credential or mode. */
import {readFileSync,readSync,closeSync} from "node:fs";
import {Socket} from "node:net";
import {RangeAccessVerifier,STAGING_VERIFIER_URL} from "./server.mjs";
import {runFixedGuestVerifierBroker,runRuntimeFencedGuestVerifierBroker} from "./fixed-guest-verifier-broker.mjs";
import {createRuntimeFencedVerifier} from "./runtime-fenced-verifier.mjs";
import {createHash} from "node:crypto";

const SESSION="123e4567-e89b-42d3-a456-426614174001";
const GRANT="rx_"+"a".repeat(64);
const JWT=Array(3).fill("x".repeat(32)).join(".");
function require(ok){if(!ok)throw Error("Isolated verifier rehearsal refused");}
async function main(){
 require([4,5].includes(process.argv.length)&&process.getuid()===22003&&process.getgid()===22003);
 const fenced=process.argv.length===5;
 require(!fenced||process.argv[4]==="--runtime-fenced");
 require(Object.keys(process.env).sort().join(",")==="LANG,PATH");
 const status=readFileSync("/proc/self/status","utf8");
 for(const field of ["Uid","Gid"])require(new RegExp("^"+field+":\\s+22003\\s+22003\\s+22003\\s+22003\\s*$","m").test(status));
 for(const field of ["CapInh","CapPrm","CapEff","CapBnd","CapAmb"])require(new RegExp("^"+field+":\\s+0+\\s*$","m").test(status));
 require(/^NoNewPrivs:\s+1\s*$/m.test(status)&&/^Groups:[ \t]*$/m.test(status));
 // The dedicated namespace has only its loopback device.
 const devices=readFileSync("/proc/net/dev","utf8").split("\n").slice(2).filter(x=>x.includes(":")).map(x=>x.split(":")[0].trim());
 require(devices.length===1&&devices[0]==="lo");
 const [fd,secretFd]=process.argv.slice(2,4).map(Number);
 require(Number.isSafeInteger(fd)&&Number.isSafeInteger(secretFd)&&fd>=3&&secretFd>=3&&fd!==secretFd);
 const bytes=Buffer.alloc(65);
 let used=0;
 try{
  while(used<bytes.length){
   const n=readSync(secretFd,bytes,used,bytes.length-used,null);
   if(n===0)break;
   used+=n;
  }
 }finally{closeSync(secretFd);}
 require(used===64);
 const secret=bytes.subarray(0,64).toString("ascii");
 bytes.fill(0);
 require(/^[a-f0-9]{64}$/.test(secret));
 let checks=0;
 if(fenced){
  // Fixed synthetic Auth and SQL adapters only. The random synthetic
  // pipe token is still validated above; it is not a real DB credential.
  const identity="11111111-1111-4111-8111-111111111111";
  const fence="22222222-2222-4222-8222-222222222222";
  const binding={sessionId:SESSION,workerOwner:"operator-ci",workerFence:fence,instanceRef:"cr-"+SESSION.replaceAll("-","")};
  const verifier=createRuntimeFencedVerifier({binding,
   authenticate:async jwt=>jwt===JWT?{id:identity,is_anonymous:false}:null,
   checkRuntimeGrant:async args=>{
    require(args.p_session===SESSION&&args.p_user===identity&&args.p_worker_owner===binding.workerOwner&&
      args.p_worker_fence===fence&&args.p_instance===binding.instanceRef&&
      args.p_token_hash===createHash("sha256").update(GRANT).digest("hex"));
    checks++;
    return checks<=3;
   }});
  await runRuntimeFencedGuestVerifierBroker({socket:new Socket({fd,readable:true,writable:true}),sessionId:SESSION,verifier,lifetimeMs:15000});
  require(checks===5);
  return;
 }
 // This module cannot make a real Edge request. The only fetcher is a
 // synthetic response function; the process also has no network interface.
 const verifier=new RangeAccessVerifier(STAGING_VERIFIER_URL,secret,async(url,opts)=>{
  require(url===STAGING_VERIFIER_URL&&opts.headers["x-range-proxy-token"]===secret&&opts.redirect==="error");
  const body=JSON.parse(opts.body);
  require(body.sessionId===SESSION&&body.action==="check");
  checks++;
  const allowed=body.accessToken===GRANT&&opts.headers["x-range-user-jwt"]===JWT&&checks<=3;
  return new Response(JSON.stringify({authorized:allowed}),{status:allowed?200:403,headers:{"content-type":"application/json","cache-control":"no-store"}});
 });
 await runFixedGuestVerifierBroker({socket:new Socket({fd,readable:true,writable:true}),sessionId:SESSION,verifier,lifetimeMs:15000});
 require(checks===5);
}
try{await main();}catch{process.exitCode=1;}
