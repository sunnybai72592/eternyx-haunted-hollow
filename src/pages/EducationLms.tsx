import { useState,useRef } from "react";
import { Link } from "react-router-dom";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { BookOpen,CheckCircle2,Plus,ArrowUp,ArrowDown,Trash2 } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { Button } from "@/components/ui/button";
import { Card,CardContent,CardHeader,CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { courseDraftSchema,courseProgress } from "@/lib/educationLmsContract.mjs";
import { educationLmsEnabled,verifiedCourseInstructor,ownedCourses,enrolledCourses,openCourse,createCourse,requestCourseReview,completeCourseLesson,loadCourseDraft,saveCourseDraft,learningEntitlement } from "@/lib/educationLmsRpc";
import type { Draft,Lesson } from "@/lib/educationLmsRpc";

const empty=():Lesson=>({title:"",body:"",minutes:20});
const initial=():Draft=>({title:"",description:"",lessons:[empty()]});
const field="w-full rounded-lg border border-border bg-background p-3 text-sm text-foreground";
const options={retry:false,staleTime:0,gcTime:0,refetchOnWindowFocus:"always" as const,refetchOnReconnect:"always" as const};
export default function EducationLms(){
 const {user,isAuthenticated,isLoading}=useAuthStore();
 return <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-6">
  <div className="mx-auto max-w-6xl space-y-6">
   <Link className="text-sm text-primary underline" to="/education">Back to Education</Link>
   <header className="rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-accent/10 p-6 sm:p-10">
    <BookOpen className="mb-3 h-8 w-8 text-primary" aria-hidden="true"/>
    <h1 className="text-3xl font-black sm:text-5xl">Course Studio &amp; Classroom</h1>
    <p className="mt-3 text-muted-foreground">Create structured learning experiences and resume your own enrolled courses.</p>
   </header>
   {!educationLmsEnabled?<p role="status">Hosted courses are not enabled in this environment.</p>:isLoading?<p role="status">Checking your session…</p>:!isAuthenticated||!user?<p>Sign in to access your courses.</p>:<AccountLms key={user.id} owner={user.id}/>}
  </div>
 </main>;
}
function AccountLms({owner}:{owner:string}){
 const cache=useQueryClient();
 const [mode,setMode]=useState<"learn"|"author">("learn");
 const [selected,setSelected]=useState<string|null>(null);
 const [lesson,setLesson]=useState(1);
 const [draft,setDraft]=useState<Draft>(initial);
 const [editing,setEditing]=useState<{id:string;revision:number;baseline:string}|null>(null);
 const dirty=editing?JSON.stringify(draft)!==editing.baseline:JSON.stringify(draft)!==JSON.stringify(initial());
 const [reviewConfirm,setReviewConfirm]=useState(false);
 const [confirm,setConfirm]=useState(false);
 const [busy,setBusy]=useState(false);
 const lock=useRef(false);
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");
 const role=useQuery({...options,queryKey:["education-lms",owner,"role"],queryFn:()=>verifiedCourseInstructor(owner)});
 const approved=role.isSuccess&&!role.isFetching&&role.data===true;
 const entitlement=useQuery({...options,queryKey:["education-lms",owner,"entitlement"],queryFn:()=>learningEntitlement(owner),enabled:mode==="learn"});
 const learningAllowed=entitlement.isSuccess&&!entitlement.isFetching&&entitlement.data==="allowed";
 const catalog=useQuery({...options,queryKey:["education-lms",owner,"catalog"],queryFn:()=>enrolledCourses(owner),enabled:mode==="learn"&&learningAllowed});
 const owned=useQuery({...options,queryKey:["education-lms",owner,"owned"],queryFn:()=>ownedCourses(owner),enabled:mode==="author"&&approved});
 const classroom=useQuery({...options,queryKey:["education-lms",owner,"open",selected],queryFn:()=>openCourse(owner,selected!),enabled:mode==="learn"&&learningAllowed&&!!selected&&catalog.isSuccess&&!catalog.isFetching&&catalog.data.some(c=>c.id===selected)});
 const visibleCourse=learningAllowed&&classroom.isSuccess&&!classroom.isFetching&&catalog.isSuccess&&!catalog.isFetching&&catalog.data.some(c=>c.id===selected)?classroom.data:null;
 const progress=visibleCourse?courseProgress(visibleCourse):null;
 const current=visibleCourse?.lessons[lesson-1];
 const valid=courseDraftSchema.safeParse(draft).success;
 function change(index:number,patch:Partial<Lesson>){setDraft(d=>({...d,lessons:d.lessons.map((l,i)=>i===index?{...l,...patch}:l)}));setConfirm(false);}
 function reorder(index:number,step:number){setDraft(d=>{const next=[...d.lessons];[next[index],next[index+step]]=[next[index+step],next[index]];return {...d,lessons:next};});setConfirm(false);}
 async function act(action:()=>Promise<unknown>,message:string,onSuccess?:()=>void){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError("");setNotice("");
  try{
   await action();
   if(useAuthStore.getState().user?.id!==owner)return;
   onSuccess?.();setNotice(message);
  }catch{if(useAuthStore.getState().user?.id===owner)setError("The server did not confirm this change. Refresh the records before retrying; it may already have been saved.");}
  finally{
   if(useAuthStore.getState().user?.id===owner){await cache.invalidateQueries({queryKey:["education-lms",owner]});setBusy(false);}
   lock.current=false;
  }
 }
 function clearEditor(){setDraft(initial());setEditing(null);setConfirm(false);setReviewConfirm(false);}
 function recover(id:string){
  if(dirty&&!window.confirm("Discard unsaved editor changes and load the selected course?"))return;
  void act(async()=>{
   const row=await loadCourseDraft(owner,id);
   if(useAuthStore.getState().user?.id!==owner)return;
   const d={title:row.title,description:row.description,lessons:row.lessons};
   setDraft(d);setConfirm(false);setReviewConfirm(false);
   setEditing(row.state==="draft"?{id:row.id,revision:row.revision,baseline:JSON.stringify(d)}:null);
  },"Course content recovered. Rejected content can only be saved as a new private course.");
 }
 function saveEditor(){
  if(!editing){void act(()=>createCourse(owner,draft),"Private course saved. Reopen it below before requesting review.",clearEditor);return;}
  const snapshot=editing,content=draft;
  void act(async()=>{
   const revision=await saveCourseDraft(owner,snapshot.id,snapshot.revision,content);
   if(useAuthStore.getState().user?.id===owner){setEditing({id:snapshot.id,revision,baseline:JSON.stringify(content)});setConfirm(false);setReviewConfirm(false);}
  },"Draft revision saved.");
 }
 function switchMode(next:"learn"|"author"){setMode(next);setSelected(null);setNotice("");setError("");}
 return <section className="space-y-5">
  <div className="flex flex-wrap gap-2">
   <Button variant={mode==="learn"?"default":"outline"} onClick={()=>switchMode("learn")} disabled={busy}>My classroom</Button>
   {approved&&<Button variant={mode==="author"?"default":"outline"} onClick={()=>switchMode("author")} disabled={busy}>Instructor studio</Button>}
   <Button variant="outline" disabled={busy} onClick={()=>void cache.invalidateQueries({queryKey:["education-lms",owner]})}>Refresh access</Button>
   <Button asChild variant="outline"><Link to="/education/courses/analytics">Learning analytics</Link></Button>
  </div>
  {role.isError&&<p role="status" className="text-muted-foreground">Instructor authorization unavailable. Learner access is checked separately.</p>}
  {notice&&<p role="status" className="rounded-lg border border-primary/25 p-3">{notice}</p>}
  {error&&<p role="alert" className="rounded-lg border border-destructive p-3">{error}</p>}
  {mode==="learn"&&!learningAllowed&&<p role="status" className="rounded-lg border p-4">{entitlement.isFetching?"Checking learning entitlement…":entitlement.data==="sandbox_only"?"Sandbox subscriptions do not grant course access.":entitlement.data==="not_entitled"?"Your current plan does not grant hosted course access.":"Learning entitlement could not be verified."} Existing progress is preserved.</p>}
  {mode==="learn"&&learningAllowed&&<>
   {catalog.isFetching?<p role="status">Checking course access…</p>:catalog.isError?<p role="alert">Courses unavailable. Refresh access to retry.</p>:catalog.isSuccess&&<>
    <h2 className="text-xl font-bold">My enrolled courses</h2>
    {catalog.data.length===0?<p>No active course enrollments.</p>:<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{catalog.data.map(c=><Card key={c.id}><CardHeader><CardTitle className="break-words text-lg">{c.title}</CardTitle></CardHeader><CardContent className="space-y-3"><p className="break-words text-sm text-muted-foreground">{c.description}</p><Progress value={100*c.completed_count/c.lesson_count} aria-label="Course completion"/><p>{c.completed_count} / {c.lesson_count} lessons completed</p><Button variant="outline" disabled={busy} onClick={()=>{setSelected(c.id);setLesson(1);}}>Open course</Button></CardContent></Card>)}</div>}
    {selected&&!catalog.data.some(c=>c.id===selected)&&<p role="alert">Your access to this course is no longer available.</p>}
   </>}
   {selected&&classroom.isFetching&&<p role="status">Loading protected lessons…</p>}
   {selected&&classroom.isError&&<p role="alert">This classroom is unavailable. Refresh your access.</p>}
   {visibleCourse&&progress&&current&&<Card><CardHeader><CardTitle className="break-words">{visibleCourse.title}</CardTitle><p>{progress.done} of {progress.total} lessons complete · {progress.percent}%</p><Progress value={progress.percent} aria-label="Classroom progress"/></CardHeader><CardContent className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
    <nav aria-label="Course lessons" className="space-y-2">{visibleCourse.lessons.map((l,i)=><Button key={i} variant={lesson===i+1?"default":"outline"} className="h-auto min-h-11 w-full justify-start whitespace-normal text-left" disabled={busy} onClick={()=>setLesson(i+1)}>{visibleCourse.completed.includes(i+1)&&<CheckCircle2 className="mr-2 h-4 w-4 shrink-0"/>}{i+1}. {l.title}</Button>)}</nav>
    <article className="min-w-0 space-y-4"><h3 className="break-words text-2xl font-semibold">{current.title}</h3><p className="text-sm text-muted-foreground">{current.minutes} minutes</p><p className="whitespace-pre-wrap break-words leading-7">{current.body}</p>
    <Button disabled={busy||visibleCourse.completed.includes(lesson)} onClick={()=>void act(()=>completeCourseLesson(owner,visibleCourse.id,lesson),"Lesson completion confirmed.")}>{visibleCourse.completed.includes(lesson)?"Completed":"Mark lesson complete"}</Button>
    <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy||lesson===1} onClick={()=>setLesson(n=>n-1)}>Previous lesson</Button><Button variant="outline" disabled={busy||lesson===progress.total} onClick={()=>setLesson(n=>n+1)}>Next lesson</Button>{progress.next>0&&<Button variant="outline" disabled={busy} onClick={()=>setLesson(progress.next)}>Continue next incomplete</Button>}</div>
    <p className="text-xs text-muted-foreground">Completion records self-reported study progress, not an examination grade or certificate.</p></article>
   </CardContent></Card>}
  </>}
  {mode==="author"&&(!approved?<p role="status">Checking verified instructor access…</p>:<>
   <Card><CardHeader><CardTitle>{editing?"Edit private course draft":"Author a new course"}</CardTitle><p className="text-sm text-muted-foreground">{editing?"Saved revision "+editing.revision+" · "+(dirty?"Unsaved changes":"Saved content"):"Create a private course. Rejected courses can be copied into a new draft."} Pending and published content cannot be edited.</p></CardHeader><CardContent className="space-y-4">
    <fieldset disabled={busy} className="space-y-4"><label className="block space-y-1">Course title<input className={field} maxLength={160} value={draft.title} onChange={e=>{setDraft(d=>({...d,title:e.target.value}));setConfirm(false);}}/></label>
    <label className="block space-y-1">Description<textarea className={field} maxLength={1500} value={draft.description} onChange={e=>{setDraft(d=>({...d,description:e.target.value}));setConfirm(false);}}/></label>
    <p>{draft.lessons.length} / 50 lessons</p>
    {draft.lessons.map((l,i)=><div key={i} className="space-y-3 rounded-xl border border-border p-4"><div className="flex flex-wrap items-center gap-2"><h3 className="mr-auto font-semibold">Lesson {i+1}</h3><Button type="button" variant="outline" size="icon" aria-label={"Move lesson "+(i+1)+" up"} disabled={i===0} onClick={()=>reorder(i,-1)}><ArrowUp className="h-4 w-4"/></Button><Button type="button" variant="outline" size="icon" aria-label={"Move lesson "+(i+1)+" down"} disabled={i===draft.lessons.length-1} onClick={()=>reorder(i,1)}><ArrowDown className="h-4 w-4"/></Button><Button type="button" variant="outline" size="icon" aria-label={"Remove lesson "+(i+1)} disabled={draft.lessons.length===1} onClick={()=>{setDraft(d=>({...d,lessons:d.lessons.filter((_,j)=>j!==i)}));setConfirm(false);}}><Trash2 className="h-4 w-4"/></Button></div>
    <label className="block space-y-1">Lesson {i+1} title<input className={field} maxLength={160} value={l.title} onChange={e=>change(i,{title:e.target.value})}/></label><label className="block space-y-1">Reading and activities<textarea className={field} rows={6} maxLength={10000} value={l.body} onChange={e=>change(i,{body:e.target.value})}/></label><label className="block space-y-1">Estimated minutes<input type="number" min={1} max={180} className={field} value={l.minutes} onChange={e=>change(i,{minutes:Number(e.target.value)})}/></label></div>)}
    <Button variant="outline" disabled={draft.lessons.length>=50} onClick={()=>{setDraft(d=>({...d,lessons:[...d.lessons,empty()]}));setConfirm(false);}}><Plus className="mr-2 h-4 w-4"/>Add lesson</Button>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>I reviewed the complete course content before saving.</label>
    {!valid&&<p className="text-sm text-muted-foreground">Enter valid titles, lesson content and durations; total course content must stay under 200 KB.</p>}
    <div className="flex flex-wrap gap-2"><Button disabled={!valid||!confirm||busy||(!!editing&&!dirty)} onClick={saveEditor}>{editing?"Save draft revision":"Save private course"}</Button><Button variant="outline" disabled={busy} onClick={()=>{if(!dirty||window.confirm("Discard unsaved changes?"))clearEditor();}}>New course</Button></div>
    {editing&&!dirty&&owned.isSuccess&&!owned.isFetching&&owned.data.some(c=>c.id===editing.id&&c.state==="draft")&&<div className="space-y-2 rounded-lg border p-3"><label className="flex gap-2"><input type="checkbox" checked={reviewConfirm} onChange={e=>setReviewConfirm(e.target.checked)}/>Submit this exact saved revision for independent review. Editing will be locked.</label><Button disabled={busy||!reviewConfirm} onClick={()=>void act(()=>requestCourseReview(owner,editing.id,editing.revision),"Publication review requested.",clearEditor)}>Request review</Button></div>}</fieldset>
   </CardContent></Card>
   <h2 className="text-xl font-bold">My authored courses</h2>
   {owned.isFetching?<p role="status">Loading owned courses…</p>:owned.isError?<p role="alert">Could not load authored courses. Refresh access.</p>:owned.isSuccess&&(owned.data.length===0?<p>No saved courses.</p>:owned.data.map(c=><Card key={c.id}><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0"><h3 className="break-words font-semibold">{c.title}</h3><p className="text-sm text-muted-foreground">{c.lesson_count} lessons · {c.state}</p></div>{(c.state==="draft"||c.state==="rejected")&&<Button disabled={busy} variant="outline" onClick={()=>recover(c.id)}>{c.state==="draft"?"Recover / edit draft":"Copy rejected course"}</Button>}</CardContent></Card>))}
  </>)}
 </section>;
}
