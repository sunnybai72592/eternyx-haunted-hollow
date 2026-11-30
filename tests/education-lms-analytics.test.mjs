import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {learnerAnalyticsSchema,validateInstructorAnalytics} from "../src/lib/educationLmsContract.mjs";
const id="10000000-0000-4000-8000-000000000001";
const daily=Array.from({length:30},(_,i)=>({day:new Date(Date.UTC(2026,10,i+1)).toISOString().slice(0,10),completed:i===29?1:0}));
const a={active_courses:1,completed_courses:0,total_lessons:2,completed_lessons:1,through_utc:"2026-11-30",daily};
test("learner analytics validates dates, exact fields and coherent counts",()=>{
 assert.ok(learnerAnalyticsSchema.safeParse(a).success);
 for(const bad of [{...a,completed_lessons:3},{...a,daily:daily.slice(1)},{...a,daily:[...daily].reverse()},{...a,study_hours:8},{...a,through_utc:"2026-11-31"}])assert.equal(learnerAnalyticsSchema.safeParse(bad).success,false);
});
test("cohort receipts suppress small-group progress and bind exact course",()=>{
 const c={course_id:id,lesson_count:2,active_learners:4,completed_learners:null,completed_lessons:null};
 assert.equal(validateInstructorAnalytics(c,id,2).completed_lessons,null);
 assert.throws(()=>validateInstructorAnalytics({...c,completed_lessons:1},id,2));
 assert.throws(()=>validateInstructorAnalytics({...c,active_learners:5},id,2));
 assert.throws(()=>validateInstructorAnalytics({...c,active_learners:5,completed_learners:1,completed_lessons:11},id,2));
 assert.equal(validateInstructorAnalytics({...c,active_learners:5,completed_learners:1,completed_lessons:3},id,2).completed_lessons,3);
});
test("analytics page is account-scoped, read-only and uses existing staging lock",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const page=read("src/pages/EducationLmsAnalytics.tsx"),sql=read("scripts/sql/staging-education-lms-analytics.sql");
 assert.match(page,/<AccountAnalytics key=\{user.id\}/);
 assert.match(page,/educationLmsEnabled/);assert.match(page,/gcTime:0/);
 assert.doesNotMatch(page,/localStorage|sessionStorage|dangerouslySetInnerHTML|\.from\(/);
 assert.match(sql,/e.user_id=learner AND e.active/);
 assert.match(sql,/c.teacher_id=teacher AND c.state='published'/);
 assert.match(sql,/WHEN cohort>=5/);
});
