import {useState,useRef} from "react";
import {Link} from "react-router-dom";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {ShieldCheck,BookOpenCheck} from "lucide-react";
import {useAuthStore} from "@/store/authStore";
import {Button} from "@/components/ui/button";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
import {idSchema} from "@/lib/educationLmsContract.mjs";
import {educationLmsEnabled,verifiedCourseAdmin,pendingCourseReviews,readCourseReview,decideCourseReview,publishedCourses,inspectCourseEnrollment,changeCourseEnrollment} from "@/lib/educationLmsRpc";
import type {CourseSummary} from "@/lib/educationLmsRpc";
const options={retry:false,staleTime:0,gcTime:0,refetchOnWindowFocus:"always" as const,refetchOnReconnect:"always" as const};
export default function EducationLmsAdmin(){
 const {user,isAuthenticated,isLoading}=useAuthStore();
 return <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-6"><div className="mx-auto max-w-6xl space-y-6">
  <Link to="/admin/education" className="text-sm text-primary underline">Back to Education administration</Link>
  <header className="rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-accent/10 p-6 sm:p-10">
   <ShieldCheck className="mb-3 h-8 w-8 text-primary" aria-hidden="true"/><h1 className="text-3xl font-black sm:text-4xl">Course administration</h1>
   <p className="mt-3 text-muted-foreground">Independent curriculum review, publication and controlled learning access.</p>
  </header>
  {!educationLmsEnabled?<p role="status">Hosted course administration is disabled.</p>:isLoading?<p role="status">Checking session…</p>:!isAuthenticated||!user?<p>Sign in to continue.</p>:<AdminAccount key={user.id} owner={user.id}/>}
 </div></main>;
}
function AdminAccount({owner}:{owner:string}){
 const cache=useQueryClient(),lock=useRef(false);
 const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState(""),[error,setError]=useState("");
 const [reviewId,setReviewId]=useState<string|null>(null),[decision,setDecision]=useState<boolean|null>(null);
 const [cursor,setCursor]=useState<string|null>(null),[courseId,setCourseId]=useState<string|null>(null);
 const [student,setStudent]=useState(""),[lookup,setLookup]=useState<string|null>(null),[enrollmentDecision,setEnrollmentDecision]=useState<boolean|null>(null);
 const role=useQuery({...options,queryKey:["education-lms-admin",owner,"role"],queryFn:()=>verifiedCourseAdmin(owner)});
 const allowed=role.isSuccess&&!role.isFetching&&role.data===true;
 const queue=useQuery({...options,queryKey:["education-lms-admin",owner,"queue"],queryFn:()=>pendingCourseReviews(owner),enabled:allowed});
 const pending=queue.isSuccess&&!queue.isFetching?queue.data.find(c=>c.id===reviewId):undefined;
 const detail=useQuery({...options,queryKey:["education-lms-admin",owner,"review",pending?.id],queryFn:()=>readCourseReview(owner,pending!),enabled:allowed&&!!pending});
 const list=useQuery({...options,queryKey:["education-lms-admin",owner,"published",cursor],queryFn:()=>publishedCourses(owner,cursor),enabled:allowed});
 const selected=list.isSuccess&&!list.isFetching?list.data.find(c=>c.id===courseId):undefined;
 const enrolled=useQuery({...options,queryKey:["education-lms-admin",owner,"enrollment",selected?.id,lookup],queryFn:()=>inspectCourseEnrollment(owner,selected!,lookup!),enabled:allowed&&!!selected&&!!lookup&&lookup===student.trim().toLowerCase()});
 const receipt=allowed&&selected&&lookup===student.trim().toLowerCase()&&enrolled.isSuccess&&!enrolled.isFetching?enrolled.data:null;
 const review=allowed&&pending&&detail.isSuccess&&!detail.isFetching?detail.data:null;
 function resetEnrollment(){setCourseId(null);setStudent("");setLookup(null);setEnrollmentDecision(null);}
 async function refresh(){setDecision(null);setEnrollmentDecision(null);await cache.invalidateQueries({queryKey:["education-lms-admin",owner]});}
 async function act(action:()=>Promise<void>,message:string,after:()=>void){
  if(lock.current||!allowed)return;
  lock.current=true;setBusy(true);setError("");setFeedback("");
  try{if(!await verifiedCourseAdmin(owner))throw Error("Admin access revoked");await action();if(useAuthStore.getState().user?.id!==owner)return;after();setFeedback(message);}
  catch{if(useAuthStore.getState().user?.id===owner)setError("The server did not confirm this change. Refresh before retrying; the action may already have committed.");}
  finally{if(useAuthStore.getState().user?.id===owner){await refresh();setBusy(false);}lock.current=false;}
 }
 if(!allowed)return <div className="space-y-3"><p role="status">{role.isFetching?"Verifying administrator access…":role.isError?"Administrator verification unavailable.":"Administrator access is required."}</p><Button variant="outline" onClick={()=>void role.refetch()}>Recheck access</Button></div>;
 return <section className="space-y-5">
  <Button variant="outline" disabled={busy} onClick={()=>void refresh()}>Refresh administration</Button>
  {feedback&&<p role="status" className="rounded-lg border p-3">{feedback}</p>}{error&&<p role="alert" className="rounded-lg border border-destructive p-3">{error}</p>}
  <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
   <Card><CardHeader><CardTitle>Pending course reviews</CardTitle><p className="text-sm text-muted-foreground">Up to 100 oldest pending requests.</p></CardHeader><CardContent className="space-y-3">
    {queue.isFetching?<p role="status">Loading review queue…</p>:queue.isError?<p role="alert">Review queue unavailable.</p>:queue.isSuccess&&(queue.data.length===0?<p>No pending courses.</p>:queue.data.map(c=><div key={c.id} className="rounded-xl border p-3 space-y-2"><h2 className="break-words font-semibold">{c.title}</h2><p>{c.lesson_count} lessons</p><Button variant="outline" disabled={busy} onClick={()=>{setReviewId(c.id);setDecision(null);}}>Inspect course</Button></div>))}
   </CardContent></Card>
   <Card><CardHeader><CardTitle>Curriculum review</CardTitle><p className="text-sm text-muted-foreground">Inspect the complete immutable lesson bundle before deciding.</p></CardHeader><CardContent className="space-y-4">
    {detail.isFetching?<p role="status">Loading private course content…</p>:detail.isError?<p role="alert">Course review content unavailable.</p>:review?<><h2 className="text-xl font-semibold break-words">{review.title}</h2><p className="whitespace-pre-wrap break-words">{review.description}</p>{review.lessons.map((l,i)=><article key={i} className="rounded-xl border p-4 space-y-2"><h3 className="font-semibold break-words">{i+1}. {l.title}</h3><p className="text-sm text-muted-foreground">{l.minutes} minutes</p><p className="whitespace-pre-wrap break-words leading-7">{l.body}</p></article>)}
     <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>setDecision(true)}>Approve &amp; publish</Button><Button variant="outline" disabled={busy} onClick={()=>setDecision(false)}>Reject course</Button></div>
     {decision!==null&&<div role="group" aria-label="Confirm publication decision" className="space-y-3 rounded-lg border p-4"><p>{decision?"Publish this course? Learners still require enrollment.":"Reject this course? It will remain unavailable to learners."}</p><Button disabled={busy} onClick={()=>void act(()=>decideCourseReview(owner,review.id,decision),decision?"Publication confirmed.":"Rejection confirmed.",()=>{setReviewId(null);setDecision(null);setCursor(null);resetEnrollment();})}>Confirm decision</Button><Button variant="ghost" disabled={busy} onClick={()=>setDecision(null)}>Cancel</Button></div>}
    </>:<p>Select a pending course to inspect.</p>}
   </CardContent></Card>
  </div>
  <Card><CardHeader><CardTitle>Published courses &amp; enrollment</CardTitle><p className="text-sm text-muted-foreground">Assign or revoke access for a known learner UUID. Revocation preserves existing completion records.</p></CardHeader><CardContent className="space-y-4">
   {list.isFetching?<p role="status">Loading published courses…</p>:list.isError?<p role="alert">Published courses unavailable.</p>:list.isSuccess&&<>
    {list.data.length===0?<p>No courses on this page.</p>:<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.data.map(c=><div key={c.id} className="rounded-xl border p-4 space-y-2"><BookOpenCheck className="h-5 w-5 text-primary" aria-hidden="true"/><h3 className="break-words font-semibold">{c.title}</h3><p className="text-sm">{c.lesson_count} lessons</p><Button variant={courseId===c.id?"default":"outline"} disabled={busy} onClick={()=>{resetEnrollment();setCourseId(c.id);}}>Manage enrollment</Button></div>)}</div>}
    <div className="flex gap-2"><Button variant="outline" disabled={!cursor||busy} onClick={()=>{setCursor(null);resetEnrollment();}}>First page</Button><Button variant="outline" disabled={list.data.length!==50||busy} onClick={()=>{setCursor(list.data[list.data.length-1].id);resetEnrollment();}}>Next page</Button></div>
   </>}
   {selected&&<section className="space-y-3 rounded-xl border p-4"><h2 className="font-semibold break-words">Enrollment: {selected.title}</h2><label className="block space-y-1">Learner Auth UUID<input className="w-full rounded-lg border bg-background p-3" maxLength={36} value={student} disabled={busy} onChange={e=>{setStudent(e.target.value);setLookup(null);setEnrollmentDecision(null);}}/></label><Button variant="outline" disabled={busy||!idSchema.safeParse(student.trim()).success} onClick={()=>{setLookup(student.trim().toLowerCase());setEnrollmentDecision(null);}}>Check enrollment</Button>
    {lookup&&enrolled.isFetching?<p role="status">Checking enrollment…</p>:lookup&&enrolled.isError?<p role="alert">Enrollment lookup unavailable.</p>:receipt&&<><p>Access: {receipt.state.replaceAll("_"," ")} · {receipt.completed_count} / {selected.lesson_count} lessons completed</p><div className="flex flex-wrap gap-2"><Button disabled={busy||receipt.state==="active"} onClick={()=>setEnrollmentDecision(true)}>Enroll learner</Button><Button variant="outline" disabled={busy||receipt.state!=="active"} onClick={()=>setEnrollmentDecision(false)}>Revoke access</Button></div>
     {enrollmentDecision!==null&&<div role="group" aria-label="Confirm enrollment change" className="space-y-2 rounded-lg border p-3"><p>{enrollmentDecision?"Grant course access to this exact learner?":"Revoke course access while preserving completed lessons?"}</p><Button disabled={busy} onClick={()=>void act(()=>changeCourseEnrollment(owner,selected.id,receipt.student_id,enrollmentDecision),"Enrollment change confirmed.",()=>setEnrollmentDecision(null))}>Confirm enrollment change</Button><Button variant="ghost" disabled={busy} onClick={()=>setEnrollmentDecision(null)}>Cancel</Button></div>}</>}
   </section>}
  </CardContent></Card>
 </section>;
}
