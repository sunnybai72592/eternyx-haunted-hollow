import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {load} from "js-yaml";
test("composed production-shaped rehearsal is offline and does not activate billing",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const w=load(read(".github/workflows/education-production-composed-rehearsal.yml"));
 assert.equal(w.jobs.rehearsal.environment,undefined);
 assert.ok(w.jobs.rehearsal.steps.some(s=>s.run?.includes("--network none")));
 const source=JSON.stringify(w);
 assert.doesNotMatch(source,/secrets\.|SUPABASE_URL|staging-education-empty-foundation/);
 for(const x of ["education-db-full-journey.sql","education-db-lms-entitlements.sql","education-db-production-composed-preservation.sql"])assert.ok(source.includes(x));
 const sql=read("scripts/sql/education-production-review-legacy-acl.sql");
 assert.equal((sql.match(/DROP POLICY IF EXISTS/g)||[]).length,11);
 assert.match(sql,/REVOKE ALL PRIVILEGES \(%s\)/);
 assert.doesNotMatch(sql,/\b(?:INSERT INTO|DELETE FROM|UPDATE)\s+public\./i);
});

test("readiness waits for final PostgreSQL listener rather than transient init socket",()=>{
 const w=load(readFileSync(new URL("../.github/workflows/education-production-composed-rehearsal.yml",import.meta.url),"utf8"));
 const start=w.jobs.rehearsal.steps.find(s=>s.name==="Start isolated disposable PostgreSQL").run;
 assert.match(start,/--network none/);
 assert.match(start,/pg_isready -h 127\.0\.0\.1 -p 5432/);
 assert.match(start,/consecutive=\$\(\(consecutive \+ 1\)\)/);
 assert.match(start,/\[ "\$consecutive" -ge 2 \]/);
 assert.match(start,/else\s+consecutive=0/);
});

test("historical column types precede policies that depend on them",()=>{
 const w=load(readFileSync(new URL("../.github/workflows/education-production-composed-rehearsal.yml",import.meta.url),"utf8"));
 const setup=w.jobs.rehearsal.steps.find(s=>s.name==="Reconstruct audited production differences and existing billing before upgrade").run;
 const fixture=setup.indexOf("tests/sql/education-db-production-composed-fixture.sql"),policy=setup.indexOf("supabase/migrations_archive/20251221200912_d6870136-afdc-4c62-bd71-adb4bd852f76.sql");
 assert.ok(fixture>=0 && policy>fixture);
});
