import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {reviewQueueSchema,publishedCourseSchema,validateReviewContent,validateEnrollment} from "../src/lib/educationLmsContract.mjs";
const id="10000000-0000-4000-8000-000000000001",student="10000000-0000-4000-8000-000000000002";
const meta={id,title:"Test course",description:"",lesson_count:1};
test("admin list and content require bounded exact receipts",()=>{
 assert.ok(reviewQueueSchema.safeParse([meta]).success);
 assert.equal(publishedCourseSchema.safeParse([meta,meta]).success,false);
 assert.equal(reviewQueueSchema.safeParse([{...meta,lessons:[]}]).success,false);
 const c={id,title:meta.title,description:"",lessons:[{title:"One",body:"Read",minutes:5}]};
 assert.equal(validateReviewContent(c,id,1).id,id);
 assert.throws(()=>validateReviewContent(c,student,1));
 assert.throws(()=>validateReviewContent(c,id,2));
});
test("enrollment receipt verifies exact course, learner and progress",()=>{
 const r={course_id:id,student_id:student,state:"revoked",completed_count:1};
 assert.equal(validateEnrollment(r,id,student,1).state,"revoked");
 assert.throws(()=>validateEnrollment(r,id,id,1));
 assert.throws(()=>validateEnrollment({...r,completed_count:2},id,student,1));
 assert.throws(()=>validateEnrollment({...r,state:"not_enrolled"},id,student,1));
});
test("admin UI rechecks role, requires confirmation and uses existing staging session boundary",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const page=read("src/pages/EducationLmsAdmin.tsx"),rpc=read("src/lib/educationLmsRpc.ts");
 assert.match(page,/<AdminAccount key=\{user.id\}/);
 assert.match(page,/if\(!await verifiedCourseAdmin\(owner\)\)/);
 assert.match(page,/Confirm decision/);assert.match(page,/Confirm enrollment change/);
 assert.match(page,/receipt=allowed&&selected/);
 assert.doesNotMatch(page,/dangerouslySetInnerHTML|localStorage|sessionStorage|\.from\(/);
 assert.match(rpc,/education_lms_admin_published/);
 assert.match(read("src/App.tsx"),/path="\/admin\/education\/courses" element=\{<RequireAuth><AdminGuard><EducationLmsAdmin/);
});
