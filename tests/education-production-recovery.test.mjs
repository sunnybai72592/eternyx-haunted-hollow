import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {load} from "js-yaml";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("offline recovery uses both synthetic archives and verifies restored access",()=>{
 const w=load(read(".github/workflows/education-production-composed-rehearsal.yml")),s=w.jobs.rehearsal.steps;
 const pre=s.findIndex(x=>x.run==="bash scripts/ci/educationOfflineRestore.sh pre");
 const post=s.findIndex(x=>x.run==="bash scripts/ci/educationOfflineRestore.sh post");
 assert.ok(pre>0 && post>pre && post<s.length-1);
 const sh=read("scripts/ci/educationOfflineRestore.sh");
 for(const marker of ["HostConfig.NetworkMode","education_ci_upgrade_baseline","pg_dump","pg_restore","--single-transaction","cmp \"$tmp/source.rows\"","cmp \"$tmp/source.schema\"","education-db-production-restored-access.sql"])assert.ok(sh.includes(marker),marker);
 assert.doesNotMatch(sh,/SUPABASE_URL|SERVICE_ROLE|https:\/\//);
 assert.match(read("scripts/sql/education-production-review-dependencies.sql"),/^BEGIN READ ONLY;/m);
});
