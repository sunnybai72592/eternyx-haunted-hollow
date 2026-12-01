/** Private inherited-stream bridge to the existing staging verifier.
 * No listener, destination input, credential logging or provider activation.
 * The trusted launcher must supply a private connected socketpair and run
 * this broker outside the privileged guest controller.
 */
import {Socket} from "node:net";
import {RangeAccessVerifier} from "./server.mjs";
import {isRuntimeFencedVerifierFor} from "./runtime-fenced-verifier.mjs";
import {validSessionId} from "../../../supabase/functions/_shared/ctf-range-worker-contract.mjs";
import {validAccessToken,validUserJwt} from "../../../supabase/functions/_shared/ctf-range-access-contract.mjs";

// Separate entrypoints; fenced callers cannot downgrade to the old client.
export async function runFixedGuestVerifierBroker(options={}){
 if(!(options.verifier instanceof RangeAccessVerifier))throw Error("Invalid legacy verifier");
 return runBroker(options);
}
export async function runRuntimeFencedGuestVerifierBroker(options={}){
 if(!isRuntimeFencedVerifierFor(options.verifier,options.sessionId))throw Error("Invalid runtime-fenced verifier");
 return runBroker(options);
}
async function runBroker({socket,sessionId,verifier,lifetimeMs=45000}={}){
  if(!(socket instanceof Socket)||socket.destroyed||socket.remoteAddress||socket.localAddress||
    !validSessionId(sessionId)||sessionId!==sessionId.toLowerCase()||
    !Number.isInteger(lifetimeMs)||lifetimeMs<1||lifetimeMs>45000)
    throw Error("Invalid private verification broker setup");
  const deadline=performance.now()+lifetimeMs;
  const expiry=setTimeout(()=>socket.destroy(),lifetimeMs);
  let pending=Buffer.alloc(0),seq=0;
  try{
    for await(const chunk of socket){
      if(socket.destroyed||performance.now()>=deadline||pending.length+chunk.length>9000)break;
      pending=Buffer.concat([pending,chunk]);
      const end=pending.indexOf(10);
      if(end===-1)continue;
      // Exactly one outstanding request; no pipelining or trailing bytes.
      if(end!==pending.length-1||seq>=64)break;
      const frame=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(pending.subarray(0,end)));
      pending=Buffer.alloc(0);
      if(!Array.isArray(frame)||frame.length!==4||frame[0]!==seq+1||
        frame[1]!==sessionId||!validAccessToken(frame[2])||!validUserJwt(frame[3]))break;
      seq++;
      let timer;
      let authorized=false;
      try{
        const ms=Math.min(3500,deadline-performance.now());
        if(ms<=0)break;
        const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(false),ms);});
        authorized=await Promise.race([verifier.check(sessionId,frame[2],frame[3]),timeout])===true;
      }catch{authorized=false;}
      finally{clearTimeout(timer);}
      if(socket.destroyed||performance.now()>=deadline)break;
      await new Promise((resolve,reject)=>socket.write(JSON.stringify([seq,authorized])+"\n",err=>err?reject(err):resolve()));
      // A denial is not cached: another request must be verified afresh.
    }
  }catch{
    // Fail closed. Never reflect raw frames, credentials, or exception details.
  }finally{
    clearTimeout(expiry);
    socket.destroy();
  }
}
