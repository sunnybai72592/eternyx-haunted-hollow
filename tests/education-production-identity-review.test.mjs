import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {load} from "js-yaml";
test("production review remains offline and fail-closed",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const sql=read("scripts/sql/education-production-review-auth-fk.sql");
 assert.match(sql,/confrelid='public.users'::regclass/);
 assert.match(sql,/NOT EXISTS\(SELECT 1 FROM auth.users/);
 assert.match(sql,/FOREIGN KEY\(user_id\) REFERENCES auth.users\(id\)/);
 assert.doesNotMatch(sql,/\b(?:INSERT INTO|DELETE FROM|UPDATE)\s+public\./i);
 const w=load(read(".github/workflows/education-production-identity-rehearsal.yml"));
 assert.equal(w.jobs.rehearsal.environment,undefined);
 assert.ok(w.jobs.rehearsal.steps.some(s=>s.run?.includes("--network none")));
 assert.doesNotMatch(JSON.stringify(w),/secrets\.|SUPABASE_URL|SERVICE_ROLE/);
});
