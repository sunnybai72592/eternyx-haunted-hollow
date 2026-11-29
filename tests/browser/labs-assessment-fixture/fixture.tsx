import {useState,useRef} from "react";
import {createRoot} from "react-dom/client";
import {AssessmentPanelView} from "@/components/labs/AssessmentPanelView";
import {assessmentAvailability} from "@/lib/eternyxRangeAssessmentClient.mjs";
import "../../../src/index.css";
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
const S="123e4567-e89b-42d3-a456-426614174001",T="123e4567-e89b-42d3-a456-426614174002";
const initial=Date.now();
function Fixture(){
 const [owner,setOwner]=useState(A);
 const [locked,setLocked]=useState(true);
 const [mode,setMode]=useState("normal");
 const [status,setStatus]=useState("running");
 const [calls,setCalls]=useState<string[]>([]);
 const current=useRef(owner);current.current=owner;
 const saved=useRef<Record<string,unknown>>({});
 const session={id:owner===A?S:T,challenge_pack:"http-basics-v1",status,started_at:new Date(initial-1000).toISOString(),expires_at:new Date(initial+600000).toISOString()};
 const provider={providerOnline:true,hostedAccessAvailable:true,assessmentAvailable:true};
 const transport={
   currentOwner:()=>current.current,
   async connect(bound:string,isCurrent:()=>boolean){
     if(bound!==current.current||!isCurrent())throw Error("stale fixture");
     return async(name:string,body:Record<string,unknown>)=>{
       setCalls(old=>[...old,name+":"+String(body.action)]);
       if(bound!==current.current||!isCurrent())throw Error("stale fixture");
       if(name==="ctf-range-access"){
         if(body.sessionId!==session.id||body.action!=="issue")throw Error("bad grant request");
         if(mode==="slow-grant")await new Promise(resolve=>setTimeout(resolve,1200));
         return {granted:true,sessionId:session.id,accessToken:"rx_"+"a".repeat(64),
           expiresAt:new Date(Date.now()+30000).toISOString(),tokenType:"Bearer",scope:"single-lab-session",hostedTargetUrl:null};
       }
       if(name!=="ctf-range-assessment"||body.sessionId!==session.id)throw Error("bad scope");
       if(body.action==="submit"){
         if(Object.keys(body).sort().join(",")!=="accessToken,action,answers,sessionId"||
           body.accessToken!=="rx_"+"a".repeat(64)||Object.keys(body.answers as object).length!==6)throw Error("invalid synthetic submission");
         saved.current[bound]={sessionId:session.id,correct:5,total:6,submittedAt:new Date().toISOString()};
         if(mode==="lost-reply")throw Error("synthetic lost reply");
       }
       if(mode==="foreign-result")return {sessionId:bound===A?T:S,correct:6,total:6,submittedAt:new Date().toISOString()};
       if(mode==="read-failure"||!saved.current[bound])throw Error("no synthetic result");
       return saved.current[bound];
     };
   }
 };
 const availability=locked?assessmentAvailability(provider,session,Date.now()):{read:true,submit:status==="running"};
 return <main className="mx-auto max-w-2xl p-4">
   <h1>Local synthetic assessment fixture</h1>
   <div className="flex flex-wrap gap-2">
     <button onClick={()=>setLocked(false)}>Open isolated fixture</button>
     <button onClick={()=>setOwner(x=>x===A?B:A)}>Switch fixture account</button>
     <button onClick={()=>setStatus("expired")}>Expire fixture session</button>
     <label>Fixture response<select value={mode} onChange={e=>setMode(e.target.value)}>
       {["normal","lost-reply","foreign-result","slow-grant","read-failure"].map(x=><option key={x}>{x}</option>)}
     </select></label>
   </div>
   <output aria-label="Fixture operations">{calls.join("|")}</output>
   <AssessmentPanelView key={owner+":"+session.id} ownerId={owner} session={session} provider={provider}
     clock={Date.now()} availability={availability} transport={transport}/>
 </main>;
}
createRoot(document.getElementById("root")!).render(<Fixture/>);
