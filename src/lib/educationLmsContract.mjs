import { z } from "zod";
const uuid=z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
const text=(min,max)=>z.string().max(max).refine(v=>v.trim().length>=min);
const count=z.number().int().min(1).max(50);
export const lessonSchema=z.object({title:text(1,160),body:text(1,10000),minutes:z.number().int().min(1).max(180)}).strict();
export const courseDraftSchema=z.object({title:text(3,160),description:z.string().max(1500),lessons:z.array(lessonSchema).min(1).max(50)}).strict().refine(v=>new TextEncoder().encode(JSON.stringify(v.lessons)).length<=200000,"Course content exceeds limit");
const meta=z.object({id:uuid,title:text(3,160),description:z.string().max(1500),lesson_count:count});
const distinct=rows=>new Set(rows.map(r=>r.id)).size===rows.length;
export const ownedSchema=z.array(meta.extend({state:z.enum(["draft","pending","published","rejected"])}).strict()).max(100).refine(distinct);
export const catalogSchema=z.array(meta.extend({completed_count:z.number().int().min(0).max(50)}).strict()).max(100).refine(distinct).refine(rows=>rows.every(r=>r.completed_count<=r.lesson_count));
export const classroomSchema=z.object({id:uuid,title:text(3,160),description:z.string().max(1500),lessons:z.array(lessonSchema).min(1).max(50),completed:z.array(count).max(50)}).strict().refine(v=>new Set(v.completed).size===v.completed.length&&v.completed.every(n=>n<=v.lessons.length));
export const idSchema=uuid;
export function validateClassroom(raw,id){const course=classroomSchema.parse(raw);if(course.id!==id)throw Error("Mismatched classroom");return course;}
export function courseProgress(course){const total=course.lessons.length,done=course.completed.length;return {done,total,percent:Math.round(done*100/total),next:course.lessons.findIndex((_,i)=>!course.completed.includes(i+1))+1};}

export const reviewQueueSchema=z.array(meta.strict()).max(100).refine(distinct);
export const publishedCourseSchema=z.array(meta.strict()).max(50).refine(distinct);
export const reviewContentSchema=z.object({id:uuid,title:text(3,160),description:z.string().max(1500),lessons:z.array(lessonSchema).min(1).max(50)}).strict();
export function validateReviewContent(raw,id,lessonCount){const course=reviewContentSchema.parse(raw);if(course.id!==id||course.lessons.length!==lessonCount)throw Error("Review target mismatch");return course;}
export const enrollmentSchema=z.object({course_id:uuid,student_id:uuid,state:z.enum(["active","revoked","not_enrolled"]),completed_count:z.number().int().min(0).max(50)}).strict().refine(v=>v.state!=="not_enrolled"||v.completed_count===0);
export function validateEnrollment(raw,course,student,lessonCount){const row=enrollmentSchema.parse(raw);if(row.course_id!==course||row.student_id!==student||row.completed_count>lessonCount)throw Error("Enrollment target mismatch");return row;}

export const revisionSchema=z.number().int().min(1).max(1000000);
export const draftReceiptSchema=reviewContentSchema.extend({revision:revisionSchema,state:z.enum(["draft","rejected"])}).strict();
export function validateDraftReceipt(raw,id){const row=draftReceiptSchema.parse(raw);if(row.id!==id)throw Error("Draft target mismatch");courseDraftSchema.parse({title:row.title,description:row.description,lessons:row.lessons});return row;}
export function validateNextRevision(raw,previous){const next=revisionSchema.parse(raw);if(next!==revisionSchema.parse(previous)+1)throw Error("Revision receipt mismatch");return next;}

const safeCount=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const utcDay=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const t=Date.parse(v+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===v;});
export const learnerAnalyticsSchema=z.object({active_courses:safeCount,completed_courses:safeCount,total_lessons:safeCount,completed_lessons:safeCount,through_utc:utcDay,daily:z.array(z.object({day:utcDay,completed:safeCount}).strict()).length(30)}).strict().refine(v=>v.completed_courses<=v.active_courses&&v.total_lessons>=v.active_courses&&v.total_lessons<=v.active_courses*50&&v.completed_lessons<=v.total_lessons&&v.completed_courses<=v.completed_lessons&&v.daily.reduce((s,d)=>s+d.completed,0)<=v.completed_lessons&&v.daily.every((d,i)=>Date.parse(d.day+"T00:00:00Z")===Date.parse(v.through_utc+"T00:00:00Z")-(29-i)*86400000));
export const instructorAnalyticsSchema=z.object({course_id:uuid,lesson_count:count,active_learners:safeCount,completed_learners:safeCount.nullable(),completed_lessons:safeCount.nullable()}).strict().refine(v=>v.active_learners<5?v.completed_learners===null&&v.completed_lessons===null:v.completed_learners!==null&&v.completed_lessons!==null&&v.completed_learners<=v.active_learners&&v.completed_lessons<=v.active_learners*v.lesson_count&&v.completed_lessons>=v.completed_learners*v.lesson_count);
export function validateInstructorAnalytics(raw,id,lessonCount){const a=instructorAnalyticsSchema.parse(raw);if(a.course_id!==id||a.lesson_count!==lessonCount)throw Error("Analytics target mismatch");return a;}

export const lmsEntitlementSchema=z.enum(["allowed","not_entitled","sandbox_only","unavailable"]);
