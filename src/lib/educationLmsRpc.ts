import { createClient } from "@supabase/supabase-js";
import { useAuthStore } from "@/store/authStore";
import { courseDraftSchema, ownedSchema, catalogSchema, validateClassroom, idSchema, reviewQueueSchema, publishedCourseSchema, validateReviewContent, validateEnrollment, validateDraftReceipt, validateNextRevision, revisionSchema, learnerAnalyticsSchema, validateInstructorAnalytics, lmsEntitlementSchema } from "@/lib/educationLmsContract.mjs";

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
export async function requestCourseReview(owner:string,id:string,revision:number){
 if(await rpc(owner,"education_lms_request_revision",{p_course:idSchema.parse(id),p_revision:revisionSchema.parse(revision)})!==true)throw Error("Review request not confirmed.");
}
export type RecoveredDraft=Draft & {id:string;revision:number;state:"draft"|"rejected"};
export async function loadCourseDraft(owner:string,id:string):Promise<RecoveredDraft>{
 return validateDraftReceipt(await rpc(owner,"education_lms_load_draft",{p_course:idSchema.parse(id)}),id);
}
export async function saveCourseDraft(owner:string,id:string,revision:number,draft:Draft){
 const d=courseDraftSchema.parse(draft);
 return validateNextRevision(await rpc(owner,"education_lms_save_draft",{p_course:idSchema.parse(id),p_revision:revisionSchema.parse(revision),p_title:d.title,p_description:d.description,p_lessons:d.lessons}),revision);
}
export async function completeCourseLesson(owner:string,id:string,number:number){
 if(!Number.isInteger(number)||number<1||number>50)throw Error("Invalid lesson.");
 if(await rpc(owner,"education_lms_complete",{p_course:idSchema.parse(id),p_lesson:number})!==true)throw Error("Completion not confirmed.");
}

export type ReviewContent=Draft & {id:string};
export type CourseEnrollment={course_id:string;student_id:string;state:"active"|"revoked"|"not_enrolled";completed_count:number};
export async function verifiedCourseAdmin(owner:string){
 const result=await rpc(owner,"is_admin");
 if(typeof result!=="boolean")throw Error("Admin verification unavailable.");
 return result;
}
export async function pendingCourseReviews(owner:string):Promise<CourseSummary[]>{return reviewQueueSchema.parse(await rpc(owner,"education_lms_review_queue"));}
export async function readCourseReview(owner:string,course:CourseSummary):Promise<ReviewContent>{
 return validateReviewContent(await rpc(owner,"education_lms_review_content",{p_course:idSchema.parse(course.id)}),course.id,course.lesson_count);
}
export async function decideCourseReview(owner:string,id:string,approve:boolean){
 if(typeof approve!=="boolean"||await rpc(owner,"education_lms_review",{p_course:idSchema.parse(id),p_approve:approve})!==true)throw Error("Review decision not confirmed.");
}
export async function publishedCourses(owner:string,after:string|null):Promise<CourseSummary[]>{
 const rows=publishedCourseSchema.parse(await rpc(owner,"education_lms_admin_published",{p_after:after===null?null:idSchema.parse(after)}));
 if(rows.some((r,i)=>r.id<=(i===0?(after??""):rows[i-1].id)))throw Error("Invalid catalog cursor");
 return rows;
}
export async function inspectCourseEnrollment(owner:string,course:CourseSummary,student:string):Promise<CourseEnrollment>{
 const id=idSchema.parse(student);
 return validateEnrollment(await rpc(owner,"education_lms_admin_enrollment",{p_course:idSchema.parse(course.id),p_student:id}),course.id,id,course.lesson_count);
}
export async function changeCourseEnrollment(owner:string,course:string,student:string,active:boolean){
 if(typeof active!=="boolean")throw Error("Invalid enrollment decision.");
 if(await rpc(owner,"education_lms_enroll",{p_course:idSchema.parse(course),p_student:idSchema.parse(student),p_active:active})!==true)throw Error("Enrollment change not confirmed.");
}

export type LearnerAnalytics={active_courses:number;completed_courses:number;total_lessons:number;completed_lessons:number;through_utc:string;daily:{day:string;completed:number}[]};
export type InstructorAnalytics={course_id:string;lesson_count:number;active_learners:number;completed_learners:number|null;completed_lessons:number|null};
export async function learnerAnalytics(owner:string):Promise<LearnerAnalytics>{return learnerAnalyticsSchema.parse(await rpc(owner,"education_lms_learner_analytics"));}
export async function instructorAnalytics(owner:string,course:CourseSummary):Promise<InstructorAnalytics>{return validateInstructorAnalytics(await rpc(owner,"education_lms_instructor_analytics",{p_course:idSchema.parse(course.id)}),course.id,course.lesson_count);}

export type LmsEntitlement="allowed"|"not_entitled"|"sandbox_only"|"unavailable";
export async function learningEntitlement(owner:string):Promise<LmsEntitlement>{return lmsEntitlementSchema.parse(await rpc(owner,"education_lms_entitlement"));}
