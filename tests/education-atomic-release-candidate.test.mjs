import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {candidateBody} from "../scripts/ci/educationAtomicCandidate.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url));
test("all exact reviewed sources are pinned and inner transactions removed",()=>{
 const sql=candidateBody();
 assert.equal((sql.match(/^-- Exact reviewed source:/gm)||[]).length,17);
 assert.doesNotMatch(sql,/^\s*(BEGIN|COMMIT|ROLLBACK|START TRANSACTION)\s*;\s*$/mi);
 assert.throws(()=>candidateBody(p=>Buffer.concat([read(p),Buffer.from("\n-- drift")])),/Unreviewed SQL source/);
});
test("atomic rehearsal is isolated and starts before historical identity conversion",()=>{
 const sh=read("scripts/ci/educationAtomicRehearsal.sh").toString(),wf=read(".github/workflows/education-production-composed-rehearsal.yml").toString();
 assert.match(sh,/education_restore_before/);
 assert.match(sh,/HostConfig.NetworkMode/);
 assert.match(sh,/--single-transaction/);
 assert.match(sh,/ETERNYX_SYNTHETIC_LATE_ABORT/);
 assert.match(sh,/cmp "\$tmp\/before.sql" "\$tmp\/after-abort.sql"/);
 const pre=wf.indexOf("Rehearse pre-upgrade synthetic logical backup"),atomic=wf.indexOf("Rehearse exact source-pinned atomic upgrade"),fk=wf.indexOf("for file in scripts/sql/education-production-review-auth-fk.sql");
 assert.ok(pre>=0&&atomic>pre&&fk>atomic);
});
