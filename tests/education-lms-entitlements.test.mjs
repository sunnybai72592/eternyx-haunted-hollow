import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {lmsEntitlementSchema} from "../src/lib/educationLmsContract.mjs";
test("strict entitlement receipt",()=>{
 for(const state of ["allowed","not_entitled","sandbox_only","unavailable"])assert.equal(lmsEntitlementSchema.parse(state),state);
 for(const bad of [true,null,"premium",{allowed:true},"free"])assert.throws(()=>lmsEntitlementSchema.parse(bad));
});
test("course access is server-gated without billing writes and local study remains independent",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const sql=read("scripts/sql/staging-education-lms-entitlements.sql");
 for(const fn of ["catalog","open","complete","learner_analytics"]){
  const start=sql.indexOf("CREATE OR REPLACE FUNCTION public.education_lms_"+fn+"(");
  assert.ok(start>=0);assert.match(sql.slice(start,sql.indexOf("END $$;",start)),/PERFORM public.education_lms_require_entitlement\(\)/);
 }
 assert.match(sql,/feature_key='education.lms'/);
 assert.match(sql,/provider='polar'/);
 assert.doesNotMatch(sql,/INSERT INTO public.plan_entitlements|consume_tool_credits|UPDATE public.billing_subscriptions/);
 assert.match(read("src/pages/EducationLms.tsx"),/visibleCourse=learningAllowed&&/);
 assert.match(read("src/pages/EducationLmsAnalytics.tsx"),/const a=learningAllowed&&/);
});
