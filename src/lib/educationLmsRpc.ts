import { createClient } from "@supabase/supabase-js";
import { useAuthStore } from "@/store/authStore";
import { courseDraftSchema, ownedSchema, catalogSchema, validateClassroom, idSchema } from "@/lib/educationLmsContract.mjs";

// Staging-only and disabled by default. No production origin or fallback.
const STAGING_URL="https://mhodwvypfbxafamkrgsk.supabase.co";
export const educationLmsEnabled=import.meta.env.VITE_EDUCATION_LMS_RPC==="true" &&
  import.meta.env.VITE_SUPABASE_URL===STAGING_URL;
export type Lesson={title:string;body:string;minutes:number};
export type Draft={title:string;description:string;lessons:Lesson[]};
export type CourseSummary={id:string;title:string;description:string;lesson_count:number};
export type OwnedCourse=CourseSummary & {state:"draft"|"pending"|"published"|"rejected"};
export type EnrolledCourse=CourseSummary & {completed_count:number};
export type Classroom={id:string;title:string;description:string;lessons:Lesson[];completed:number[]};
function requireOwner(owner:string){
  const state=useAuthStore.getState();
  if(!educationLmsEnabled||state.isLoading||!state.isAuthenticated||state.user?.id!==owner||state.session?.user.id!==owner||!state.session.access_token)
    throw Error("Course session is unavailable.");
  return state.session.access_token;
}
async function rpc(owner:string,name:string,args:Record<string,unknown>={}):Promise<unknown>{
  const token=requireOwner(owner);
  // Bind the request to this exact authenticated session; never use a later
  // account's token for an earlier user's draft or completion action.
  const client=createClient(STAGING_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,{
    accessToken:async()=>{if(requireOwner(owner)!==token)throw Error("Session changed");return token;},
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  });
  const {data,error}=await client.rpc(name,args);
  requireOwner(owner);
  if(error||data===null)throw Error("Course service did not confirm the request.");
  return data;
}
export async function verifiedCourseInstructor(owner:string){
  const result=await rpc(owner,"education_instructor_access");
  if(!result||typeof result!=="object"||typeof (result as {approved?:unknown}).approved!=="boolean")throw Error("Instructor permission unavailable.");
  return (result as {approved:boolean}).approved;
}
export async function ownedCourses(owner:string):Promise<OwnedCourse[]>{return ownedSchema.parse(await rpc(owner,"education_lms_owned"));}
export async function enrolledCourses(owner:string):Promise<EnrolledCourse[]>{return catalogSchema.parse(await rpc(owner,"education_lms_catalog"));}
export async function openCourse(owner:string,id:string):Promise<Classroom>{return validateClassroom(await rpc(owner,"education_lms_open",{p_course:idSchema.parse(id)}),id);}
export async function createCourse(owner:string,draft:Draft){
 const d=courseDraftSchema.parse(draft);
 return idSchema.parse(await rpc(owner,"education_lms_create",{p_title:d.title,p_description:d.description,p_lessons:d.lessons}));
}
export async function requestCourseReview(owner:string,id:string){
 if(await rpc(owner,"education_lms_request",{p_course:idSchema.parse(id)})!==true)throw Error("Review request not confirmed.");
}
export async function completeCourseLesson(owner:string,id:string,number:number){
 if(!Number.isInteger(number)||number<1||number>50)throw Error("Invalid lesson.");
 if(await rpc(owner,"education_lms_complete",{p_course:idSchema.parse(id),p_lesson:number})!==true)throw Error("Completion not confirmed.");
}
