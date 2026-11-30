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
