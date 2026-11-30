import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {courseDraftSchema,catalogSchema,ownedSchema,validateClassroom,courseProgress} from "../src/lib/educationLmsContract.mjs";
const id="10000000-0000-4000-8000-000000000001";
const lesson={title:"First lesson",body:"Read this lesson.",minutes:20};
const draft={title:"Synthetic course",description:"",lessons:[lesson]};
test("course schema rejects extra ownership, score, HTML metadata, excessive content and invalid duration",()=>{
 assert.ok(courseDraftSchema.safeParse(draft).success);
 for(const x of [{...draft,teacher_id:id},{...draft,lessons:[{...lesson,score:100}]},{...draft,lessons:[{...lesson,minutes:0}]},{...draft,lessons:Array(51).fill(lesson)},{...draft,lessons:Array(30).fill({...lesson,body:"x".repeat(9000)})}])assert.equal(courseDraftSchema.safeParse(x).success,false);
});
test("server receipts reject mixed target, duplicate and out-of-range progress",()=>{
 const raw={...draft,id,completed:[1]};
 assert.deepEqual(courseProgress(validateClassroom(raw,id)),{done:1,total:1,percent:100,next:0});
 assert.throws(()=>validateClassroom(raw,"10000000-0000-4000-8000-000000000002"));
 for(const completed of [[1,1],[2],[0]])assert.throws(()=>validateClassroom({...raw,completed},id));
 const row={id,title:draft.title,description:"",lesson_count:1,completed_count:1};
 assert.ok(catalogSchema.safeParse([row]).success);
 assert.equal(catalogSchema.safeParse([row,row]).success,false);
 assert.equal(catalogSchema.safeParse([{...row,completed_count:2}]).success,false);
 assert.equal(ownedSchema.safeParse([{id,title:draft.title,description:"",lesson_count:1,state:"published",score:100}]).success,false);
});
test("UI is isolated, feature locked, session-bound, and does not bypass RPC or render HTML",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const api=read("src/lib/educationLmsRpc.ts"),page=read("src/pages/EducationLms.tsx"),app=read("src/App.tsx");
 assert.match(api,/VITE_EDUCATION_LMS_RPC==="true"/);
 assert.match(api,/VITE_SUPABASE_URL===STAGING_URL/);
 assert.match(api,/accessToken:async\(\)=>\{if\(requireOwner\(owner\)!==token\)/);
 assert.match(page,/<AccountLms key=\{user.id\}/);
 assert.match(page,/gcTime:0/);
 assert.match(page,/classroom.isSuccess&&!classroom.isFetching/);
 assert.match(page,/lock.current/);
 assert.doesNotMatch(page,/dangerouslySetInnerHTML|localStorage|sessionStorage|\.from\(/);
 assert.match(app,/path="\/education\/courses" element=\{<RequireAuth><EducationLms/);
});
