import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("worker health is aggregate-only and staging inspection cannot invoke grading",()=>{
 const sql=read("scripts/sql/education-production-review-worker-monitoring.sql"),gate=read("scripts/sql/education-staging-worker-readiness.sql");
 assert.match(sql,/auth.uid\(\) IS NULL OR public.is_admin\(\) IS DISTINCT FROM true/);
 assert.match(sql,/empty_execution_gate/);
 assert.match(sql,/TO authenticated;/);
 assert.doesNotMatch(sql,/\b(?:INSERT INTO|UPDATE|DELETE FROM)\s+public\./i);
 assert.match(gate,/BEGIN READ ONLY;/);
 assert.match(gate,/ROLLBACK;/);
 assert.doesNotMatch(gate,/(?:SELECT|PERFORM)\s+public\.education_worker_(?:expire|grade_batch)\(/i);
});
