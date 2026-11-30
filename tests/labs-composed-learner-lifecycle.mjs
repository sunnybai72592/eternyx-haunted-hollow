// Disposable PG17 only. Actual RPCs and signatures; simulated runtime and Auth.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash,generateKeyPairSync,randomBytes} from "node:crypto";
import {createEvidence,admitEvidence,admitFencedEvidence,issueRuntimeSignerAuthorization,createReviewedRuntimeEvidence,createReviewedEvidenceAdmission,publicKeyFingerprint,submitLearnerAssessment,readLearnerAssessment}
  from "../infrastructure/cyber-range/provider/http-assessment-evidence.mjs";

const name=process.argv[2];
assert.match(name??"",/^eternyx-learner-ci-[0-9]+-[0-9]+$/);
const owner="operator-lifecycle-ci", replacement="operator-recovery-ci";
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
const user=id=>({id,is_anonymous:false});
const hash=s=>createHash("sha256").update(s).digest("hex");
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const answers={"authorization-denial":403,"unknown-resource":404,"method-restriction":405,
  "allowed-method":"GET","cache-policy":"no-store","content-sniffing":"nosniff"};
const bundle="a".repeat(64);
const {privateKey,publicKey}=generateKeyPairSync("ed25519");
const trustedFingerprint=publicKeyFingerprint(privateKey);
const responses=[["200 OK",'{"status":"ready"}'],["200 OK",'{"role":"learner","data":"synthetic"}'],
 ["403 Forbidden",'{"error":"forbidden"}'],["404 Not Found",'{"error":"not_found"}'],
 ["405 Method Not Allowed",'{"error":"method_not_allowed"}']].map(([status,body],i)=>Buffer.from(
 "HTTP/1.1 "+status+"\r\nContent-Type: application/json\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n"+
 (i===4?"Allow: GET\r\n":"")+"Content-Length: "+Buffer.byteLength(body)+"\r\n\r\n"+body));

function query(sql,role="service_role"){
  assert.ok(["service_role","postgres","authenticated","anon","eternyx_labs_observe_call","eternyx_labs_grade_call","eternyx_labs_challenge_call"].includes(role));
  const result=spawnSync("docker",["exec","-i",name,"psql","-X","-qAt","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1"],
    {input:"SET ROLE "+role+";\n"+sql+"\n",encoding:"utf8",timeout:20000});
  if(result.error||result.status!==0)throw Error("Disposable SQL execution failed: "+(result.stderr??result.error));
  return result.stdout.trim();
}
const call=(fn,args=[])=>{
  assert.match(fn,/^ctf_[a-z_]+$/);
  return JSON.parse(query("SELECT to_jsonb(public."+fn+"("+args.map(v=>v===null?"NULL":lit(v)).join(",")+"));"));
};
const check=(id,who,token)=>call("ctf_range_check_access_grant",[id,who,hash(token)]);
const request=id=>call("ctf_range_request_session",[id,"http-basics-v1"]);
const instance=id=>"cr-"+id.replaceAll("-","");
const issue=(who,id,token)=>call("ctf_range_issue_access_grant",[who,id,hash(token)]);
const stop=(who,id)=>call("ctf_range_stop_session",[who,id]);
const read=(who,id)=>readLearnerAssessment({user:user(who),sessionId:id,rpc});
async function rpc(fn,p){
  let args;
  if(fn==="ctf_http_record_observation")args=[p.p_user,p.p_session,p.p_bundle,p.p_transcript,JSON.stringify(p.p_facts),p.p_instance,p.p_nonce];
  else if(fn==="ctf_http_record_fenced_observation")args=[p.p_user,p.p_session,p.p_bundle,p.p_transcript,JSON.stringify(p.p_facts),p.p_instance,p.p_nonce,p.p_worker_owner,p.p_worker_fence];
  else if(fn==="ctf_http_submit_assessment")args=[p.p_user,p.p_session,p.p_grant_hash,JSON.stringify(p.p_answers)];
  else if(fn==="ctf_http_read_assessment")args=[p.p_user,p.p_session];
  else throw Error("Unexpected rehearsal RPC");
  // Actual private wrapper calls under separate emulated service identities.
  const routes={ctf_http_record_fenced_observation:["record_fenced","eternyx_labs_observe_call"],
    ctf_http_submit_assessment:["submit_grade","eternyx_labs_grade_call"],
    ctf_http_read_assessment:["read_grade","eternyx_labs_grade_call"]};
  const route=routes[fn];
  if(!route)return {data:call(fn,args),error:null};
  return {data:JSON.parse(query("SELECT to_jsonb(eternyx_labs_assessment_private."+route[0]+"("+args.map(v=>v===null?"NULL":lit(v)).join(",")+"));",route[1])),error:null};
}
function signed(who,id,nonce=randomBytes(32).toString("hex")){
  const expected={userId:who,sessionId:id,instanceRef:instance(id),bundleSha:bundle,nonce};
  const now=Date.now();
  return {expected,responses,publicKey,trustedFingerprint,envelope:createEvidence({expected,responses,privateKey,now}),now,rpc};
}
const submit=(who,id,token,values=answers)=>submitLearnerAssessment({user:user(who),body:{sessionId:id,accessToken:token,answers:values},rpc});

assert.equal(request(A).reason,"provider_offline");
let lease=call("ctf_range_worker_acquire",[owner,null]);
assert.equal(lease.ok,true);
const fence=lease.fence_id;
assert.equal(call("ctf_range_worker_claim",[owner,fence]).reason,"provider_offline");
query("UPDATE public.ctf_range_provider SET enabled=true,ingress_approved=true,max_active_sessions=2,max_starts_per_24h=2,max_reserved_minutes_per_24h=30,last_heartbeat_at=clock_timestamp();","postgres");
const a=request(A),b=request(B);
assert.equal(a.ok,true);assert.equal(b.ok,true);
const sa=a.session_id,sb=b.session_id;
assert.notEqual(sa,sb);
assert.equal(request(A).session_id,sa);
assert.equal(issue(A,sa,"rx_"+"1".repeat(64)).ok,false);
assert.equal(stop(B,sa).ok,false);
const claimed=[call("ctf_range_worker_claim",[owner,fence]),call("ctf_range_worker_claim",[owner,fence])];
assert.ok(claimed.every(x=>x.ok===true));
assert.deepEqual(new Set(claimed.map(x=>x.session_id)),new Set([sa,sb]));
for(const id of [sa,sb])assert.equal(call("ctf_range_worker_report",[owner,fence,id,"running",instance(id)]),true);
assert.equal(call("ctf_range_worker_claim",[owner,fence]).reason,"budget_exhausted");
console.log("PASS default-off, two-account queue, fenced claims, start budgets");

const ta="rx_"+randomBytes(32).toString("hex"),tb="rx_"+randomBytes(32).toString("hex");
assert.equal(issue(B,sa,tb).ok,false);
assert.equal(issue(A,sa,ta).ok,true);assert.equal(issue(B,sb,tb).ok,true);
assert.equal(check(sa,A,ta),true);assert.equal(check(sb,B,tb),true);
assert.equal(check(sa,B,ta),false);assert.equal(check(sa,A,tb),false);
const visible=(who)=>JSON.parse(query("SELECT set_config('request.jwt.claim.sub',"+lit(who)+",false) AS ignored; SELECT coalesce(jsonb_agg(id ORDER BY id),'[]'::jsonb) FROM public.ctf_range_sessions;","authenticated").split("\n").at(-1));
assert.deepEqual(visible(A),[sa]);assert.deepEqual(visible(B),[sb]);
assert.throws(()=>query("SELECT provider_instance_ref FROM public.ctf_range_sessions;","authenticated"),/permission denied/i);
assert.throws(()=>query("SELECT id FROM public.ctf_range_sessions;","anon"),/permission denied/i);
console.log("PASS access grants, browser RLS and private instance columns");

await assert.rejects(admitFencedEvidence({...signed(A,sa),workerOwner:owner,workerFence:fence}));
for(const role of ["service_role","eternyx_labs_observe_call","eternyx_labs_grade_call","anon","authenticated"]){
 for(const table of ["ctf_http_assessment_observations","ctf_http_assessment_results"]){
  assert.throws(()=>query("INSERT INTO public."+table+" DEFAULT VALUES;",role),/permission denied/i);
  assert.throws(()=>query("SELECT count(*) FROM public."+table+";",role),/permission denied/i);
 }
 assert.throws(()=>query("SELECT public.ctf_http_record_observation(NULL,NULL,NULL,NULL,NULL,NULL,NULL);",role),/permission denied/i);
}
for(const role of ["service_role","eternyx_labs_observe_call","anon","authenticated"])
 assert.throws(()=>query("SELECT eternyx_labs_assessment_private.read_grade(NULL,NULL);",role),/permission denied/i);
for(const role of ["service_role","eternyx_labs_grade_call","anon","authenticated"])
 assert.throws(()=>query("SELECT eternyx_labs_assessment_private.record_fenced(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);",role),/permission denied/i);
assert.equal(query("SELECT count(*) FROM pg_roles WHERE rolname IN ('eternyx_labs_observe_owner','eternyx_labs_grade_owner','eternyx_labs_observe_call','eternyx_labs_grade_call') AND NOT rolcanlogin AND NOT rolbypassrls AND NOT rolsuper AND NOT rolcreaterole;","postgres"),"4");
assert.equal(query("SELECT count(*) FROM pg_auth_members WHERE roleid IN (SELECT oid FROM pg_roles WHERE rolname IN ('eternyx_labs_observe_owner','eternyx_labs_grade_owner'));","postgres"),"0");
console.log("PASS private role split, direct record writes blocked, no legacy RPC or cross-role admission");
query("UPDATE public.ctf_http_assessment_policy SET enabled=true,reviewed_bundle_sha="+lit(bundle)+";","postgres");
await assert.rejects(submit(A,sa,ta));
const ea=signed(A,sa),eb=signed(B,sb);
await assert.rejects(admitEvidence({...ea,expected:{...ea.expected,userId:B}}));
const admit=(input,workerOwner=owner,workerFence=fence)=>admitFencedEvidence({...input,workerOwner,workerFence});
await assert.rejects(admit(ea,"foreign-worker"));
await assert.rejects(admit(ea,owner,"ffffffff-ffff-4fff-8fff-ffffffffffff"));
query("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()-interval '1 second';","postgres");
await assert.rejects(admit(ea));
assert.equal(query("SELECT count(*) FROM public.ctf_http_assessment_observations;","postgres"),"0");
query("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()+interval '180 seconds';","postgres");
assert.throws(()=>query("SELECT public.ctf_http_record_fenced_observation(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);","authenticated"),/permission denied/i);
assert.throws(()=>query("SELECT public.ctf_http_record_fenced_observation(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);","anon"),/permission denied/i);
// Independent synthetic reviewer and runtime keys. The reviewed path is
// now the positive admission route; the earlier low-level negative tests
// still exercise the DB fence independently of cryptography.
const reviewer=generateKeyPairSync("ed25519");
const reviewFields={reviewerPrivateKey:reviewer.privateKey,signerPublicKey:publicKey,workerOwner:owner,workerFence:fence,bundleSha:bundle,
 validFrom:Date.now()-1000,validUntil:Date.now()+120000};
const authorization=issueRuntimeSignerAuthorization(reviewFields);
const reviewedAdmit=createReviewedEvidenceAdmission({reviewerPublicKey:reviewer.publicKey,
 reviewerFingerprint:publicKeyFingerprint(reviewer.privateKey),rpc});
const reviewed=input=>({authorization,signerPublicKey:publicKey,expected:input.expected,responses,
 proof:createReviewedRuntimeEvidence({authorization,expected:input.expected,responses,privateKey,now:Date.now()})});
const issueChallenge=(who,id,worker=owner,workerFence=fence)=>JSON.parse(query(
 "SELECT eternyx_labs_assessment_private.issue_challenge("+[who,id,bundle,worker,workerFence].map(lit).join(",")+");","eternyx_labs_challenge_call"));
for(const role of ["service_role","eternyx_labs_observe_call","eternyx_labs_grade_call","anon","authenticated"]){
 assert.throws(()=>query("SELECT eternyx_labs_assessment_private.issue_challenge(NULL,NULL,NULL,NULL,NULL);",role),/permission denied/i);
}
assert.throws(()=>query("SELECT eternyx_labs_assessment_private.record_fenced(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);","eternyx_labs_challenge_call"),/permission denied/i);
assert.throws(()=>query("SELECT count(*) FROM eternyx_labs_assessment_private.observation_challenges;","eternyx_labs_challenge_call"),/permission denied/i);
assert.deepEqual(issueChallenge(B,sa),{ok:false});
assert.deepEqual(issueChallenge(A,sa,"foreign-worker"),{ok:false});
assert.deepEqual(issueChallenge(A,sa,owner,"ffffffff-ffff-4fff-8fff-ffffffffffff"),{ok:false});
await assert.rejects(reviewedAdmit(reviewed(ea))); // correctly signed but no issued nonce
const ca=issueChallenge(A,sa),cb=issueChallenge(B,sb);
assert.equal(ca.ok,true);assert.equal(cb.ok,true);
assert.match(ca.nonce,/^[a-f0-9]{64}$/);assert.notEqual(ca.nonce,cb.nonce);
assert.deepEqual(issueChallenge(A,sa),{ok:false});
await assert.rejects(reviewedAdmit(reviewed(signed(A,sa,cb.nonce))));
await assert.rejects(reviewedAdmit(reviewed(ea))); // runtime-selected nonce
const ra=reviewed(signed(A,sa,ca.nonce)),rb=reviewed(signed(B,sb,cb.nonce));
assert.equal(query("SELECT count(*) FROM eternyx_labs_assessment_private.observation_challenges WHERE consumed_at IS NOT NULL;","postgres"),"0");
// Move only the disposable challenge timestamps temporarily to exercise expiry.
const saved=JSON.parse(query("SELECT jsonb_build_object('issued',issued_at,'expires',expires_at) FROM eternyx_labs_assessment_private.observation_challenges WHERE session_id="+lit(sa)+";","postgres"));
query("UPDATE eternyx_labs_assessment_private.observation_challenges SET issued_at=clock_timestamp()-interval '2 seconds',expires_at=clock_timestamp()-interval '1 second' WHERE session_id="+lit(sa)+";","postgres");
await assert.rejects(reviewedAdmit(ra));
query("UPDATE eternyx_labs_assessment_private.observation_challenges SET issued_at="+lit(saved.issued)+",expires_at="+lit(saved.expires)+" WHERE session_id="+lit(sa)+";","postgres");
console.log("PASS separate issuer, unknown and foreign nonce denial, expired challenge denial, one challenge per session");
const foreignReviewer=generateKeyPairSync("ed25519");
const foreign=issueRuntimeSignerAuthorization({...reviewFields,reviewerPrivateKey:foreignReviewer.privateKey});
const refenced=issueRuntimeSignerAuthorization({...reviewFields,workerFence:"ffffffff-ffff-4fff-8fff-ffffffffffff"});
await assert.rejects(reviewedAdmit({...ra,authorization:foreign}));
await assert.rejects(reviewedAdmit({...ra,authorization:refenced}));
assert.equal(query("SELECT count(*) FROM public.ctf_http_assessment_observations;","postgres"),"0");
assert.equal((await reviewedAdmit(ra)).recorded,true);
assert.equal((await reviewedAdmit(rb)).recorded,true);
await assert.rejects(reviewedAdmit(ra));
assert.equal(query("SELECT count(*) FROM eternyx_labs_assessment_private.observation_challenges WHERE consumed_at IS NOT NULL;","postgres"),"2");
console.log("PASS two issued challenges consumed atomically with observations");
console.log("PASS independent synthetic reviewer pin, reviewed signer and fence binding, certificate substitution denial");
console.log("PASS fenced observation: wrong owner, wrong fence, expired lease, direct RPC denial, valid signed evidence and replay");
await assert.rejects(submit(B,sa,ta));await assert.rejects(submit(A,sa,tb));
const grade=await submit(A,sa,ta,{...answers,"authorization-denial":200});
assert.equal(grade.correct,5);assert.equal(grade.total,6);
await assert.rejects(submit(A,sa,ta));
assert.equal((await read(A,sa)).correct,5);
await assert.rejects(read(B,sa));
await assert.rejects(readLearnerAssessment({user:{id:A,is_anonymous:true},sessionId:sa,rpc}));
assert.equal((await submit(B,sb,tb)).correct,6);
console.log("PASS real signed evidence to SQL, owner-only scoring, one submission and result read");

assert.equal(stop(A,sa).status,"stopping");
assert.equal(check(sa,A,ta),false);
assert.equal(check(sb,B,tb),true);
await assert.rejects(submit(A,sa,ta));
assert.equal(request(A).session_id,sa);
assert.equal(call("ctf_range_worker_report",[owner,fence,sa,"stopped",null]),true);
assert.equal((await read(A,sa)).correct,5);
assert.equal(query("SELECT count(*) FROM public.ctf_range_access_grants WHERE session_id="+lit(sa)+" AND revoked_at IS NOT NULL;"),"1");
const next=request(A);
assert.equal(next.ok,true);assert.notEqual(next.session_id,sa);
assert.equal(call("ctf_range_worker_claim",[owner,fence]).reason,"budget_exhausted");
assert.equal(stop(A,next.session_id).status,"stopped");
console.log("PASS stop revocation, survivor access, retained grade, restart budget");

query("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()-interval '1 second';","postgres");
const takeover=call("ctf_range_worker_acquire",[replacement,null]);
assert.equal(takeover.ok,true);assert.notEqual(takeover.fence_id,fence);
const inventory=call("ctf_range_worker_inventory",[replacement,takeover.fence_id]);
assert.equal(inventory.ok,true);assert.deepEqual(inventory.sessions.map(x=>x.id),[sb]);
assert.equal(call("ctf_range_worker_report",[owner,fence,sb,"stopped",null]),false);
assert.equal(call("ctf_range_worker_report",[replacement,takeover.fence_id,sb,"expired",null]),true);
assert.equal(check(sb,B,tb),false);assert.equal((await read(B,sb)).correct,6);
assert.equal(query("SELECT count(*) FROM public.ctf_range_sessions WHERE status IN ('queued','provisioning','running','stopping');"),"0");
assert.equal(query("SELECT count(*) FROM public.ctf_http_assessment_results;","postgres"),"2");
query("UPDATE public.ctf_range_provider SET enabled=false,ingress_approved=false,max_active_sessions=0,max_starts_per_24h=0,max_reserved_minutes_per_24h=0; UPDATE public.ctf_http_assessment_policy SET enabled=false;","postgres");
assert.equal(request(B).reason,"provider_offline");
console.log("PASS fenced takeover, simulated cleanup, expiry revocation and default-off restoration");
console.log(JSON.stringify({schema:"eternyx-composed-learner-rehearsal-v1",actualPostgresRpcVerified:true,
  actualEd25519Verification:true,syntheticAuthUsers:true,simulatedRuntimeEvidence:true,
  hostedIngressVerified:false,dedicatedHardwareVerified:false,productionReleaseReady:false}));
