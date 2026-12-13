// Disposable networkless PG17 only; real migration source, synthetic rows.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {buildTriggerAclRehearsal} from "../scripts/labs-trigger-acl-rehearsal.mjs";
import {STAGING_REF} from "../scripts/labs-assessment-staging-package.mjs";
const name=process.argv[2];
assert.match(name??"",/^eternyx-learner-ci-[0-9]+-[0-9]+$/);
const source=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
function query(sql){
 const r=spawnSync("docker",["exec","-i",name,"psql","-X","-qAt","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8",timeout:30000});
 if(r.error||r.status!==0)throw Error("Disposable trigger ACL rehearsal failed: "+(r.stderr??""));
 return r.stdout.trim();
}
for(const p of ["20261111210000_pentest_engagement_management","20261123110000_docker_release_review_history","20261123120000_docker_reviewer_accountability_and_event_chain"]){
 query(source("supabase/migrations_archive/"+p+".sql"));
}
const funcs=["set_pentest_engagement_updated_at","docker_release_event_before_insert","docker_release_event_prevent_mutation"];
for(const f of funcs)query("GRANT EXECUTE ON FUNCTION public."+f+"() TO PUBLIC,anon,authenticated,service_role;");
const acl=()=>query("SELECT jsonb_agg(jsonb_build_object('name',proname,'acl',proacl::text,'body',prosrc) ORDER BY proname) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN("+funcs.map(f=>"'"+f+"'").join(",")+");");
const before=acl();
const {sql}=await buildTriggerAclRehearsal(STAGING_REF);
assert.equal(JSON.parse(query(sql)).publicExecuteRemovedWithinTransaction,3);
assert.equal(acl(),before);
query(sql.replace(/ROLLBACK;\s*$/,source("tests/sql/labs-trigger-acl-regression.sql")+"\nROLLBACK;\n"));
assert.equal(acl(),before);
assert.equal(query("SELECT (SELECT count(*) FROM public.pentest_engagements)+(SELECT count(*) FROM public.docker_release_review_events);"),"0");
console.log("PASS targeted PUBLIC EXECUTE rollback, explicit ACL preservation, pentest isolation and Docker chain regression");
