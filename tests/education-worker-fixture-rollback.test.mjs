import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("hosted rehearsal copies reviewed worker bodies with exact fixture predicate and rolls back",()=>{
 const s=read("scripts/sql/education-staging-worker-fixture-rollback.sql");
 const extract=(source,name)=>{const at=source.indexOf("CREATE FUNCTION public."+name+"(");return source.slice(at,source.indexOf("\nEND $fn$;",at)+"\nEND $fn$;".length)};
 const scope="a.test_id=current_setting('eternyx.worker_fixture_test')::uuid AND a.id IN (current_setting('eternyx.worker_fixture_a')::uuid,current_setting('eternyx.worker_fixture_b')::uuid)";
 for(const [file,name,temp,anchor] of [["protected-worker","education_worker_expire","education_fixture_expire"," WHERE a.status='in_progress'"],["worker-retry","education_worker_grade_batch","education_fixture_grade_batch"," WHERE coalesce(retry.quarantined,false)=false"]]){
  const original=extract(read("scripts/sql/education-production-review-"+file+".sql"),name);
  const copy=original.replace("CREATE FUNCTION public."+name,"CREATE FUNCTION pg_temp."+temp).replace("SECURITY DEFINER","SECURITY INVOKER").replace(anchor," WHERE "+scope+"\n AND "+anchor.slice(7));
  assert.ok(s.includes(copy),name);
  assert.ok(s.includes(original.split("AS $fn$")[1].split("$fn$;")[0]));
 }
 assert.match(s,/BEGIN ISOLATION LEVEL REPEATABLE READ;/);
 assert.match(s,/ROLLBACK;\s*$/);
 assert.doesNotMatch(s,/^\s*COMMIT\s*;/mi);
 assert.doesNotMatch(s,/(?:SELECT|PERFORM)\s+public\.education_worker_(?:expire|grade_batch)\(/i);
 assert.match(s,/EXCEPT ALL/);
 assert.match(s,/REVOKE ALL ON FUNCTION pg_temp\.education_fixture_expire/);
});

test("synthetic exam bank is a complete dollar-quoted JSON literal",()=>{
 const s=read("scripts/sql/education-staging-worker-fixture-rollback.sql");
 const bank=s.match(/education_instructor_create_draft\(\$bank\$([\s\S]*?)\$bank\$::jsonb\)/);
 assert.ok(bank,"missing paired bank delimiters");
 const data=JSON.parse(bank[1]);
 assert.equal(data.questions.length,2);
 assert.equal(data.questions.reduce((sum,q)=>sum+q.points,0),10);
});
