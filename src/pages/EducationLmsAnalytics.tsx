import {useState} from "react";
import {Link} from "react-router-dom";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {BarChart3} from "lucide-react";
import {useAuthStore} from "@/store/authStore";
import {Button} from "@/components/ui/button";
import {Card,CardHeader,CardTitle,CardContent} from "@/components/ui/card";
import {Progress} from "@/components/ui/progress";
import {educationLmsEnabled,learnerAnalytics,instructorAnalytics,ownedCourses,verifiedCourseInstructor,learningEntitlement} from "@/lib/educationLmsRpc";
const options={retry:false,staleTime:0,gcTime:0,refetchOnWindowFocus:"always" as const,refetchOnReconnect:"always" as const};
const percent=(a:number,b:number)=>b?Math.round(a*100/b):0;
function Metric({label,value}:{label:string;value:number|string}){return <Card><CardContent className="p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-3xl font-bold tabular-nums">{value}</p></CardContent></Card>;}
export default function EducationLmsAnalytics(){
 const {user,isAuthenticated,isLoading}=useAuthStore();
 return <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-6"><div className="mx-auto max-w-6xl space-y-6">
  <Link className="text-sm text-primary underline" to="/education/courses">Back to courses</Link>
  <header className="rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-accent/10 p-6 sm:p-10"><BarChart3 className="mb-3 h-8 w-8 text-primary" aria-hidden="true"/><h1 className="text-3xl font-black sm:text-5xl">Learning analytics</h1><p className="mt-3 text-muted-foreground">Server-recorded completion, not grades or measured study time.</p></header>
  {!educationLmsEnabled?<p role="status">Hosted analytics are disabled.</p>:isLoading?<p role="status">Checking session…</p>:!isAuthenticated||!user?<p>Sign in to view analytics.</p>:<AccountAnalytics key={user.id} owner={user.id}/>}
 </div></main>;
}
function AccountAnalytics({owner}:{owner:string}){
 const cache=useQueryClient();
 const [selected,setSelected]=useState("");
 const entitlement=useQuery({...options,queryKey:["education-lms",owner,"entitlement"],queryFn:()=>learningEntitlement(owner)});
 const learningAllowed=entitlement.isSuccess&&!entitlement.isFetching&&entitlement.data==="allowed";
 const learner=useQuery({...options,queryKey:["education-lms",owner,"analytics"],queryFn:()=>learnerAnalytics(owner),enabled:learningAllowed});
 const role=useQuery({...options,queryKey:["education-lms",owner,"analytics-role"],queryFn:()=>verifiedCourseInstructor(owner)});
 const approved=role.isSuccess&&!role.isFetching&&role.data===true;
 const courses=useQuery({...options,queryKey:["education-lms",owner,"analytics-owned"],queryFn:()=>ownedCourses(owner),enabled:approved});
 const published=approved&&courses.isSuccess&&!courses.isFetching?courses.data.filter(c=>c.state==="published"):[];
 const course=published.find(c=>c.id===selected);
 const cohort=useQuery({...options,queryKey:["education-lms",owner,"analytics-cohort",course?.id],queryFn:()=>instructorAnalytics(owner,course!),enabled:!!course&&approved});
 const a=learningAllowed&&learner.isSuccess&&!learner.isFetching?learner.data:null;
 const c=approved&&course&&cohort.isSuccess&&!cohort.isFetching?cohort.data:null;
 const max=a?Math.max(1,...a.daily.map(d=>d.completed)):1;
 return <section className="space-y-6">
  <Button variant="outline" onClick={()=>void cache.invalidateQueries({queryKey:["education-lms",owner]})}>Refresh analytics</Button>
  <h2 className="text-2xl font-bold">My learning progress</h2>
  {!learningAllowed?<p role="status">Learning analytics requires verified course entitlement. Existing progress is preserved.</p>:learner.isFetching?<p role="status">Refreshing recorded progress…</p>:learner.isError?<p role="alert">Learning analytics unavailable. Refresh to retry.</p>:a&&<>
    <div className="grid gap-3 grid-cols-2 lg:grid-cols-4"><Metric label="Active courses" value={a.active_courses}/><Metric label="Completed courses" value={a.completed_courses}/><Metric label="Completed lessons" value={a.completed_lessons}/><Metric label="Remaining lessons" value={a.total_lessons-a.completed_lessons}/></div>
    <Card><CardHeader><CardTitle>Overall completion</CardTitle></CardHeader><CardContent className="space-y-3"><p>{a.total_lessons?percent(a.completed_lessons,a.total_lessons)+"%":"No enrolled lessons"} · {a.completed_lessons} / {a.total_lessons}</p><Progress value={percent(a.completed_lessons,a.total_lessons)} aria-label="Overall lesson completion"/><p className="text-sm text-muted-foreground">Only currently active enrollments are included.</p></CardContent></Card>
    <Card><CardHeader><CardTitle>30-day completion history</CardTitle><p className="text-sm text-muted-foreground">UTC dates through {a.through_utc}. Self-reported lesson completion records.</p></CardHeader><CardContent className="space-y-4">
      <div className="flex h-32 items-end gap-1" aria-hidden="true">{a.daily.map(d=><div key={d.day} className="flex flex-1 h-full items-end"><div className="w-full rounded-t bg-primary/80" style={{height:(d.completed/max*100)+"%"}}/></div>)}</div>
      <p className="text-sm">{a.daily.reduce((sum,d)=>sum+d.completed,0)} lessons marked complete in the displayed period.</p>
      <details><summary className="cursor-pointer text-sm font-medium">View daily records</summary><div className="mt-2 grid gap-1 sm:grid-cols-3">{a.daily.map(d=><p key={d.day} className="text-sm tabular-nums">{d.day}: {d.completed}</p>)}</div></details>
    </CardContent></Card>
  </>}
  {role.isError&&<p role="status">Instructor authorization unavailable.</p>}
  {approved&&<Card><CardHeader><CardTitle>Instructor course insights</CardTitle><p className="text-sm text-muted-foreground">Only your published courses. No learner names or individual records. Progress totals are withheld for cohorts below five active learners.</p></CardHeader><CardContent className="space-y-4">
   {courses.isFetching?<p role="status">Checking published courses…</p>:courses.isError?<p role="alert">Owned courses unavailable.</p>:published.length===0?<p>No published courses.</p>:<label className="block space-y-2">Published course<select className="w-full rounded-lg border border-border bg-background p-3" value={course?.id??""} onChange={e=>setSelected(e.target.value)}><option value="">Select a course</option>{published.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>}
   {course&&cohort.isFetching?<p role="status">Loading course statistics…</p>:course&&cohort.isError?<p role="alert">Course statistics unavailable.</p>:c&&<>
    <div className="grid gap-3 sm:grid-cols-3"><Metric label="Active learners" value={c.active_learners}/><Metric label="Fully completed learners" value={c.completed_learners??"Withheld"}/><Metric label="Lessons completed" value={c.completed_lessons??"Withheld"}/></div>
    {c.completed_lessons!==null?<><p>Aggregate lesson completion: {percent(c.completed_lessons,c.active_learners*c.lesson_count)}%</p><Progress value={percent(c.completed_lessons,c.active_learners*c.lesson_count)} aria-label="Aggregate course completion"/></>:<p className="text-sm text-muted-foreground">Not enough active learners for progress reporting.</p>}
   </>}
  </CardContent></Card>}
 </section>;
}
