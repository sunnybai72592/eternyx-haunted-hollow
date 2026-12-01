import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const sql=readFileSync(new URL("../scripts/sql/education-production-review-worker-requeue.sql",import.meta.url),"utf8");
test("quarantine recovery is admin checked, exact version and one-shot",()=>{
 assert.equal((sql.match(/public\.is_admin\(\) IS DISTINCT FROM true/g)||[]).length,2);
 assert.match(sql,/FOR UPDATE NOWAIT/);
 assert.match(sql,/r\.updated_at IS DISTINCT FROM p_quarantined_at/);
 assert.match(sql,/failure_count=4,quarantined=false/);
 assert.match(sql,/attempt_id uuid PRIMARY KEY/);
 assert.doesNotMatch(sql,/(?:UPDATE|DELETE FROM|INSERT INTO)\s+public\.(?:user_attempts|user_answers|education_final_grades)\b/i);
 assert.match(sql,/REVOKE ALL ON public\.education_worker_requeue_receipts FROM PUBLIC,anon,authenticated,service_role/);
});
