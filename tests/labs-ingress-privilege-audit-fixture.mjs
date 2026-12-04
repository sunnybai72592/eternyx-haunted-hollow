// Disposable networkless PG17 only. Verify actual catalog drift detection.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
const name=process.argv[2];
assert.match(name??"",/^eternyx-learner-ci-[0-9]+-[0-9]+$/);
const source=readFileSync(new URL("../scripts/sql/labs-ingress-privilege-readonly.sql",import.meta.url),"utf8");
function query(sql){
 const r=spawnSync("docker",["exec","-i",name,"psql","-X","-qAt","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8",timeout:20000});
 if(r.error||r.status!==0)throw Error("Disposable catalog audit failed: "+(r.stderr??""));
 return r.stdout.trim();
}
const audit=()=>JSON.parse(query(source));
const baseline=audit();
assert.equal(baseline.catalog.caller_valid,true);
assert.equal(baseline.catalog.login_absent,true);
assert.equal(baseline.catalog.target_callable,true);
assert.equal(baseline.activationAuthorized,false);
assert.equal(baseline.actualLoginVerified,false);
query("CREATE SCHEMA phase94_fixture; CREATE TABLE phase94_fixture.probe(id int); GRANT USAGE ON SCHEMA phase94_fixture TO PUBLIC; GRANT SELECT ON phase94_fixture.probe TO PUBLIC; CREATE FUNCTION phase94_fixture.probe_fn() RETURNS int LANGUAGE sql AS 'SELECT 1'; GRANT EXECUTE ON FUNCTION phase94_fixture.probe_fn() TO PUBLIC;");
try{
 const drift=audit();
 assert.equal(drift.catalog.relation_access_count,baseline.catalog.relation_access_count+1);
 assert.equal(drift.catalog.extra_callable_routines,baseline.catalog.extra_callable_routines+1);
 assert.equal(drift.candidateBoundaryPassed,false);
 assert.equal(drift.activationAuthorized,false);
}finally{query("DROP SCHEMA phase94_fixture CASCADE;");}
assert.deepEqual(audit(),baseline);
console.log("PASS read-only catalog privilege audit and PUBLIC grant drift detection");
