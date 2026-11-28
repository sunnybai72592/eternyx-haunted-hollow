import { useEffect, useRef, useState } from "react";
import { ClipboardCheck, LockKeyhole } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuthStore } from "@/store/authStore";
import { assessmentAvailability, QUESTIONS, completeAnswers, submitAssessment, readAssessment } from "@/lib/eternyxRangeAssessmentClient.mjs";

type Grade={sessionId:string;correct:number;total:number;submittedAt:string};
type Props={
 ownerId:string;
 session:{id:string;challenge_pack:string;status:string;started_at:string|null;expires_at:string};
 provider:{providerOnline:boolean;hostedAccessAvailable:boolean;assessmentAvailable?:boolean};
 clock:number;
};
const button="min-h-11 rounded-xl border border-border bg-background/70 px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

export default function RangeAssessmentPanel({ownerId,session,provider,clock}:Props){
 const [answers,setAnswers]=useState<Record<string,string|number>>({});
 const [grade,setGrade]=useState<Grade|null>(null);
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);
 const [uncertain,setUncertain]=useState(false);
 const pending=useRef(false);
 const generation=useRef(0);
 const mounted=useRef(false);
 const availability=assessmentAvailability(provider,session,clock);
 const current=useRef(availability);
 current.current=availability;
 const sessionExpiry=Date.parse(session.expires_at);
 useEffect(()=>{
   mounted.current=true;
   return ()=>{mounted.current=false;++generation.current;pending.current=false;};
 },[]);
 useEffect(()=>{
   if(!availability.read){
     ++generation.current;pending.current=false;setBusy(false);setGrade(null);setAnswers({});setMessage("");setUncertain(false);
   }
 },[availability.read]);
 const operate=async(action:"submit"|"read")=>{
   if(pending.current||!availability.read||(action==="submit"&&(!availability.submit||uncertain||grade||!completeAnswers(answers))))return;
   pending.current=true;setBusy(true);setMessage("");
   const ticket=++generation.current;
   const isCurrent=()=>{
     const auth=useAuthStore.getState();
     return mounted.current&&generation.current===ticket&&auth.isAuthenticated&&auth.user?.id===ownerId&&
       current.current.read&&(action==="read"||(current.current.submit&&sessionExpiry>Date.now()));
   };
   const sameOwner=()=>mounted.current&&generation.current===ticket&&useAuthStore.getState().isAuthenticated&&
       useAuthStore.getState().user?.id===ownerId;
   try{
     const {data,error}=await supabase.auth.getSession();
     if(error||!isCurrent()||data.session?.user.id!==ownerId||!data.session.access_token)throw Error("Authentication unavailable");
     const jwt=data.session.access_token;
     const invoke=async(name:string,body:Record<string,unknown>)=>{
       if(!isCurrent())throw Error("Assessment context changed");
       const {data,error}=await supabase.functions.invoke(name,{body,headers:{Authorization:"Bearer "+jwt}});
       if(error||!isCurrent())throw Error("Assessment unavailable");
       return data;
     };
     const result=action==="submit"
       ?await submitAssessment({sessionId:session.id,answers,invoke,isCurrent,clock:Date.now,sessionExpiry})
       :await readAssessment({sessionId:session.id,invoke,isCurrent});
     if(isCurrent()){
       setGrade(result);setAnswers({});setUncertain(false);
       setMessage("Verified assessment result retrieved.");
     }
   }catch{
     if(sameOwner()&&current.current.read){
       if(action==="submit")setUncertain(true);
       setMessage(action==="submit"?"Submission could not be confirmed. Check the saved result before taking another action. No automatic retry.":"No verified result could be retrieved. This does not establish that a submission is absent.");
     }
   }finally{if(sameOwner()){pending.current=false;setBusy(false);}}
 };
 const answered=QUESTIONS.filter(q=>q.options.includes(answers[q.key])).length;
 if(!availability.read)return <section className="mt-4 rounded-xl border border-border/70 bg-card/60 p-4">
   <h4 className="flex items-center gap-2 text-sm font-semibold"><LockKeyhole className="h-4 w-4 text-primary"/> HTTP security assessment</h4>
   <p className="mt-2 text-sm text-muted-foreground">Six-question assessment and private results are prepared. Hosted grading remains unavailable until the reviewed runtime, evidence and authentication gates are enabled. No answers or grades are generated here.</p>
 </section>;
 return <section className="mt-4 space-y-4 rounded-xl border border-primary/20 bg-card/70 p-4 sm:p-5" aria-label="HTTP security assessment">
   <h4 className="flex items-center gap-2 font-semibold"><ClipboardCheck className="h-5 w-5 text-primary"/> HTTP security assessment</h4>
   {grade ? <div className="rounded-xl border border-border p-4" role="status">
     <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Verified result</p>
     <p className="mt-2 text-3xl font-bold tabular-nums">{grade.correct} / {grade.total}</p>
     <progress aria-label="Correct answers" className="mt-3 h-2 w-full accent-primary" value={grade.correct} max={grade.total}/>
     <p className="mt-2 text-xs text-muted-foreground">Submitted {new Date(grade.submittedAt).toLocaleString()}. One assessment per session.</p>
   </div> : availability.submit ? <form className="space-y-4" onSubmit={event=>{event.preventDefault();void operate("submit");}}>
     <p className="text-sm text-muted-foreground">Use the responses observed in your assigned lab. Answers are graded only by the server.</p>
     <p className="text-xs font-medium" role="status">{answered} of 6 answered</p>
     <progress aria-label="Questions answered" value={answered} max={6} className="h-2 w-full accent-primary"/>
     {QUESTIONS.map(q=><fieldset key={q.key} className="space-y-2 rounded-lg border border-border p-3" disabled={busy||uncertain}>
       <legend className="px-1 text-sm font-medium">{q.label}</legend>
       <div className="flex flex-wrap gap-2">{q.options.map(option=><label key={String(option)} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
         <input type="radio" name={session.id+":"+q.key} checked={answers[q.key]===option} onChange={()=>setAnswers(old=>({...old,[q.key]:option}))} required/>
         {String(option)}
       </label>)}</div>
     </fieldset>)}
     <button className={button+" bg-primary text-primary-foreground"} disabled={busy||uncertain||!completeAnswers(answers)} type="submit">Submit final assessment</button>
   </form> : <p className="text-sm text-muted-foreground">Submission requires a running, unexpired approved session. Previously saved results may still be retrieved.</p>}
   <button className={button} type="button" disabled={busy} onClick={()=>void operate("read")}>{busy?"Checking…":"Check saved result"}</button>
   {message&&<p role="status" className="text-sm text-muted-foreground">{message}</p>}
 </section>;
}
