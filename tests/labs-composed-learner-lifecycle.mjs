// Disposable PG17 only. Actual RPCs and signatures; simulated runtime and Auth.
import assert from "node:assert/strict";
import {spawnSync,spawn} from "node:child_process";
import {once} from "node:events";
import {runFixedGuestVerifierBroker,runRuntimeFencedGuestVerifierBroker} from "../infrastructure/cyber-range/ingress/fixed-guest-verifier-broker.mjs";
import {createHash,generateKeyPairSync,randomBytes} from "node:crypto";
import {verifyRangeGrantCore} from "../supabase/functions/_shared/ctf-range-access-contract.mjs";
import {RangeAccessVerifier,STAGING_VERIFIER_URL,startLocalIngress} from "../infrastructure/cyber-range/ingress/server.mjs";
import {createRuntimeFencedVerifier} from "../infrastructure/cyber-range/ingress/runtime-fenced-verifier.mjs";
import {createStagingCredentialedVerifier,STAGING_AUTH_ISSUER,STAGING_AUTH_USER_URL,PRIVATE_GRANT_SQL,INGRESS_LOGIN} from "../infrastructure/cyber-range/ingress/staging-credentialed-verifier.mjs";
import {createServer} from "node:http";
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
  assert.ok(["service_role","postgres","authenticated","anon","eternyx_labs_observe_call","eternyx_labs_grade_call","eternyx_labs_challenge_call","eternyx_labs_ingress_call"].includes(role));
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
const fencedCheck=(id,who,token,worker=owner,workerFence=fence,ref=instance(id))=>JSON.parse(query(
 "SELECT to_jsonb(eternyx_labs_assessment_private.check_runtime_grant("+[id,who,hash(token),worker,workerFence,ref].map(lit).join(",")+"));","eternyx_labs_ingress_call"));
assert.equal(query("SELECT count(*) FROM eternyx_labs_assessment_private.runtime_access_binding;","postgres"),"2");
for(const role of ["service_role","authenticated","anon","eternyx_labs_ingress_call"]){
 assert.throws(()=>query("SELECT count(*) FROM eternyx_labs_assessment_private.runtime_access_binding;",role),/permission denied/i);
 assert.throws(()=>query("UPDATE eternyx_labs_assessment_private.runtime_access_binding SET bound_at=clock_timestamp();",role),/permission denied/i);
}
for(const role of ["service_role","authenticated","anon","eternyx_labs_observe_call","eternyx_labs_grade_call","eternyx_labs_challenge_call"])
 assert.throws(()=>query("SELECT eternyx_labs_assessment_private.check_runtime_grant(NULL,NULL,NULL,NULL,NULL,NULL);",role),/permission denied/i);
assert.equal(fencedCheck(sa,A,ta),true);
assert.equal(fencedCheck(sb,B,tb),true);
assert.equal(fencedCheck(sa,B,ta),false);
assert.equal(fencedCheck(sa,A,tb),false);
assert.equal(fencedCheck(sa,A,ta,"foreign-worker"),false);
assert.equal(fencedCheck(sa,A,ta,owner,"ffffffff-ffff-4fff-8fff-ffffffffffff"),false);
assert.equal(fencedCheck(sa,A,ta,owner,fence,instance(sb)),false);
query("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()-interval '1 second';","postgres");
assert.equal(fencedCheck(sa,A,ta),false);
assert.equal(fencedCheck(sb,B,tb),false);
query("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()+interval '180 seconds';","postgres");
assert.equal(fencedCheck(sa,A,ta),true);
console.log("PASS private runtime binding, scoped ingress role, cross-identity and expired worker fence denial");

// Actual host verifier client -> actual Edge authorization core -> actual
// disposable SQL. The only substituted boundary is HTTPS/Auth transport.
// No remote requests, no real users and no active hosted deployment.
const jwtA=Array(3).fill("a".repeat(32)).join("."),jwtB=Array(3).fill("b".repeat(32)).join(".");
const jwtAnon=Array(3).fill("c".repeat(32)).join(".");
const proxy="d".repeat(64);
let checks=0,sqlChecks=0;
const db={
 auth:{getUser:async jwt=>({data:{user:jwt===jwtA?user(A):jwt===jwtB?user(B):jwt===jwtAnon?{id:A,is_anonymous:true}:null},error:null})},
 rpc:async(fn,args)=>{
  assert.equal(fn,"ctf_range_check_access_grant");
  assert.deepEqual(Object.keys(args).sort(),["p_session_id","p_token_hash","p_user_id"]);
  assert.match(args.p_token_hash,/^[a-f0-9]{64}$/);
  sqlChecks++;
  return {data:call(fn,[args.p_session_id,args.p_user_id,args.p_token_hash]),error:null};
 }
};
const verifier=new RangeAccessVerifier(STAGING_VERIFIER_URL,proxy,async(url,opts)=>{
 assert.equal(url,STAGING_VERIFIER_URL);assert.equal(opts.redirect,"error");
 assert.equal(opts.headers["x-range-proxy-token"],proxy);checks++;
 const status=await verifyRangeGrantCore({userJwt:opts.headers["x-range-user-jwt"],body:JSON.parse(opts.body),db});
 return new Response(JSON.stringify({authorized:status===200}),{status,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"}});
});
assert.equal(await verifier.check(sa,ta,jwtA),true);
assert.equal(await verifier.check(sb,tb,jwtB),true);
assert.equal(await verifier.check(sa,ta,jwtB),false);
assert.equal(await verifier.check(sa,tb,jwtA),false);
assert.equal(await verifier.check(sb,ta,jwtA),false);
assert.equal(await verifier.check(sa,ta,jwtAnon),false);
assert.equal(await verifier.check(sa,ta,Array(3).fill("z".repeat(32)).join(".")),false);
assert.equal(sqlChecks,5);
const absent="rx_"+randomBytes(32).toString("hex");
assert.equal(await verifier.check(sa,absent,jwtA),false);
// Preserve original grant timestamps while testing expiry in disposable DB.
const savedGrant=JSON.parse(query("SELECT jsonb_build_object('issued',issued_at,'expires',expires_at) FROM public.ctf_range_access_grants WHERE token_hash="+lit(hash(ta))+";","postgres"));
query("UPDATE public.ctf_range_access_grants SET issued_at=clock_timestamp()-interval '2 seconds',expires_at=clock_timestamp()-interval '1 second' WHERE token_hash="+lit(hash(ta))+";","postgres");
assert.equal(await verifier.check(sa,ta,jwtA),false);
assert.equal(await verifier.check(sb,tb,jwtB),true);
query("UPDATE public.ctf_range_access_grants SET issued_at="+lit(savedGrant.issued)+",expires_at="+lit(savedGrant.expires)+" WHERE token_hash="+lit(hash(ta))+";","postgres");
query("UPDATE public.ctf_range_provider SET last_heartbeat_at=clock_timestamp()-interval '61 seconds';","postgres");
assert.equal(await verifier.check(sa,ta,jwtA),false);
query("UPDATE public.ctf_range_provider SET last_heartbeat_at=clock_timestamp(),ingress_approved=false;","postgres");
assert.equal(await verifier.check(sa,ta,jwtA),false);
query("UPDATE public.ctf_range_provider SET ingress_approved=true;","postgres");
assert.equal(await verifier.check(sa,ta,jwtA),true);
assert.equal(checks,13);assert.equal(sqlChecks,11);
console.log("PASS composed host verifier, Auth-derived identity, real SQL grant checks, expiry and provider lock");

// Connect the new server adapter to the actual private SQL caller role.
// No legacy RPC, broad service key, remote Auth call or real host claim.
const makeRuntimeVerifier=(sessionId,workerOwner=owner,workerFence=fence)=>createRuntimeFencedVerifier({
 binding:{sessionId,workerOwner,workerFence,instanceRef:instance(sessionId)},
 authenticate:async jwt=>(await db.auth.getUser(jwt)).data.user,
 checkRuntimeGrant:async p=>JSON.parse(query("SELECT to_jsonb(eternyx_labs_assessment_private.check_runtime_grant("+
   [p.p_session,p.p_user,p.p_token_hash,p.p_worker_owner,p.p_worker_fence,p.p_instance].map(lit).join(",")+"));","eternyx_labs_ingress_call"))
});
const runtimeA=makeRuntimeVerifier(sa),runtimeB=makeRuntimeVerifier(sb);
assert.equal(await runtimeA.check(sa,ta,jwtA),true);
assert.equal(await runtimeB.check(sb,tb,jwtB),true);
assert.equal(await runtimeA.check(sb,tb,jwtB),false);
assert.equal(await runtimeA.check(sa,ta,jwtB),false);
assert.equal(await runtimeA.check(sa,tb,jwtA),false);
assert.equal(await runtimeA.check(sa,ta,jwtAnon),false);
assert.equal(await makeRuntimeVerifier(sa,"foreign-worker").check(sa,ta,jwtA),false);
assert.equal(await makeRuntimeVerifier(sa,owner,"ffffffff-ffff-4fff-8fff-ffffffffffff").check(sa,ta,jwtA),false);

// Actual loopback ingress and SQL verification before forwarding and
// again before response delivery. The upstream is a synthetic fixture,
// not a live microVM, and is never reachable off loopback.
let forwarded=0,expireDuringExchange=false;
const upstream=createServer((req,res)=>{
 forwarded++;
 assert.equal(req.headers["x-eternyx-auth-jwt"],undefined);
 assert.equal(req.headers.authorization,"Bearer "+"e".repeat(64));
 if(expireDuringExchange)query("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()-interval '1 second';","postgres");
 res.end("SYNTHETIC_RUNTIME_RESPONSE");
});
let ingress;
try{
 await new Promise((resolve,reject)=>{upstream.once("error",reject);upstream.listen(0,"127.0.0.1",resolve);});
 ingress=await startLocalIngress({sessionId:sa,gatewayPort:upstream.address().port,gatewayToken:"e".repeat(64),verifier:runtimeA});
 const url="http://127.0.0.1:"+ingress.port+"/api/tickets";
 const send=(token,jwt)=>fetch(url,{headers:{authorization:"Bearer "+token,"x-eternyx-auth-jwt":jwt},signal:AbortSignal.timeout(10000)});
 assert.equal((await send(ta,jwtB)).status,403);assert.equal(forwarded,0);
 const positive=await send(ta,jwtA);
 assert.equal(positive.status,200);assert.equal(await positive.text(),"SYNTHETIC_RUNTIME_RESPONSE");
 expireDuringExchange=true;
 const revoked=await send(ta,jwtA);
 assert.equal(revoked.status,403);assert.doesNotMatch(await revoked.text(),/SYNTHETIC_RUNTIME_RESPONSE/);
 assert.equal((await send(ta,jwtA)).status,403);assert.equal(forwarded,2);
}finally{
 if(ingress)await ingress.close();
 await new Promise(resolve=>upstream.close(resolve));
 query("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()+interval '180 seconds';","postgres");
}
console.log("PASS runtime-fenced verifier with actual private SQL and loopback response suppression");

// Actual inherited private socket -> Python gateway -> fenced Node
// verifier -> actual private SQL. CI-only fixture; synthetic Auth and
// guest bytes. This database-backed test does not drop process privileges.
let brokerChecks=0;
const brokerVerifier=createRuntimeFencedVerifier({
 binding:{sessionId:sa,workerOwner:owner,workerFence:fence,instanceRef:instance(sa)},
 authenticate:async jwt=>(await db.auth.getUser(jwt)).data.user,
 checkRuntimeGrant:async p=>{
  brokerChecks++;
  if(brokerChecks===4)query("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()-interval '1 second';","postgres");
  return JSON.parse(query("SELECT to_jsonb(eternyx_labs_assessment_private.check_runtime_grant("+
   [p.p_session,p.p_user,p.p_token_hash,p.p_worker_owner,p.p_worker_fence,p.p_instance].map(lit).join(",")+"));","eternyx_labs_ingress_call"));
 }
});
await assert.rejects(runRuntimeFencedGuestVerifierBroker({sessionId:sa,verifier}));
await assert.rejects(runRuntimeFencedGuestVerifierBroker({sessionId:sb,verifier:brokerVerifier}));
await assert.rejects(runFixedGuestVerifierBroker({sessionId:sa,verifier:brokerVerifier}));
const child=spawn("python3",["-I","-B","tests/labs-fenced-broker-pg-client.py"],{stdio:["pipe","pipe","pipe","pipe"]});
const childDone=once(child,"close");
const watchdog=setTimeout(()=>child.kill("SIGKILL"),15000);
let output="";
child.stdout.setEncoding("utf8");
child.stdout.on("data",s=>{output+=s;if(output.length>512)child.kill("SIGKILL");});
child.stderr.resume();
child.stdin.on("error",()=>{});
try{
 child.stdin.end(JSON.stringify({session:sa,other:sb,grant:ta,jwt:jwtA}));
 await runRuntimeFencedGuestVerifierBroker({socket:child.stdio[3],sessionId:sa,verifier:brokerVerifier,lifetimeMs:12000});
 const [status]=await childDone;
 assert.equal(status,0);assert.equal(brokerChecks,5);
 assert.equal(output.trim(),"PASS fixed Python guest gateway, fenced broker, response suppression");
}finally{
 clearTimeout(watchdog);
 if(child.exitCode===null&&child.signalCode===null)child.kill("SIGKILL");
 await childDone.catch(()=>{});
 query("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()+interval '180 seconds';","postgres");
}
console.log("PASS actual private broker, Python gateway and PostgreSQL fence revocation composition");

// Disposable local Unix-socket login ONLY; no passwords or hosted login.
query("CREATE ROLE "+INGRESS_LOGIN+" LOGIN INHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION; GRANT eternyx_labs_ingress_call TO "+INGRESS_LOGIN+" WITH ADMIN FALSE, INHERIT TRUE, SET FALSE;","postgres");
function credentialQuery(sql,args,login=INGRESS_LOGIN){
 assert.equal(sql,PRIVATE_GRANT_SQL);
 const q="PREPARE check_grant(uuid,uuid,text,text,uuid,text) AS "+sql+"; EXECUTE check_grant("+args.map(lit).join(",")+");";
 const result=spawnSync("docker",["exec","-i",name,"psql","-X","-qAt","-U",login,"-d","postgres","-v","ON_ERROR_STOP=1"],{input:q,encoding:"utf8",timeout:5000});
 if(result.error||result.status!==0)throw Error("Disposable restricted login query failed");
 assert.match(result.stdout.trim(),/^[tf]$/);
 return {rows:[{authorized:result.stdout.trim()==="t"}]};
}
const signedFixture=who=>[Buffer.from(JSON.stringify({alg:"HS256"})).toString("base64url"),
 Buffer.from(JSON.stringify({iss:STAGING_AUTH_ISSUER,aud:"authenticated",role:"authenticated",sub:who,session_id:who,exp:Math.floor(Date.now()/1000)+120})).toString("base64url"),"x".repeat(43)].join(".");
const authA=signedFixture(A),authB=signedFixture(B);
let verifiedCalls=0;
const credentialed=(id,login=INGRESS_LOGIN)=>createStagingCredentialedVerifier({
 binding:{sessionId:id,workerOwner:owner,workerFence:fence,instanceRef:instance(id)},
 publishableKey:"sb_publishable_"+"q".repeat(32),
 fetcher:async(url,opts)=>{
  assert.equal(url,STAGING_AUTH_USER_URL);assert.equal(opts.redirect,"error");
  const who=opts.headers.authorization==="Bearer "+authA?A:opts.headers.authorization==="Bearer "+authB?B:null;
  return new Response(JSON.stringify(who?{id:who,role:"authenticated",is_anonymous:false}:{}),{status:who?200:401,headers:{"content-type":"application/json"}});
 },
 query:async(sql,args)=>{verifiedCalls++;return credentialQuery(sql,args,login);}
});
const credentialA=credentialed(sa),credentialB=credentialed(sb);
assert.equal(await credentialA.check(sa,ta,authA),true);
assert.equal(await credentialB.check(sb,tb,authB),true);
assert.equal(await credentialA.check(sa,ta,authB),false);
assert.equal(await credentialA.check(sb,tb,authB),false);
assert.equal(await credentialed(sa,"postgres").check(sa,ta,authA),false);
assert.equal(await credentialed(sa,"service_role").check(sa,ta,authA),false);
assert.equal(verifiedCalls,5);
query("GRANT eternyx_labs_grade_call TO "+INGRESS_LOGIN+" WITH INHERIT TRUE, SET FALSE;","postgres");
assert.equal(await credentialA.check(sa,ta,authA),false);
query("REVOKE eternyx_labs_grade_call FROM "+INGRESS_LOGIN+";","postgres");
query("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()-interval '1 second';","postgres");
assert.equal(await credentialA.check(sa,ta,authA),false);
query("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()+interval '180 seconds';","postgres");
assert.equal(await credentialA.check(sa,ta,authA),true);
// Remove the only inherited caller role; both learners must lose access.
query("REVOKE eternyx_labs_ingress_call FROM "+INGRESS_LOGIN+";","postgres");
assert.equal(await credentialA.check(sa,ta,authA),false);
assert.equal(await credentialB.check(sb,tb,authB),false);
query("GRANT eternyx_labs_ingress_call TO "+INGRESS_LOGIN+" WITH ADMIN FALSE, INHERIT TRUE, SET FALSE;","postgres");
assert.equal(await credentialA.check(sa,ta,authA),true);
assert.equal(await credentialB.check(sb,tb,authB),true);
query("ALTER ROLE "+INGRESS_LOGIN+" NOLOGIN;","postgres");
assert.equal(await credentialA.check(sa,ta,authA),false);
assert.equal(await credentialB.check(sb,tb,authB),false);
query("DROP ROLE "+INGRESS_LOGIN+";","postgres");
assert.equal(query("SELECT count(*) FROM pg_roles WHERE rolname="+lit(INGRESS_LOGIN)+";","postgres"),"0");
console.log("PASS two-account caller revocation, NOLOGIN denial and disposable login cleanup");
console.log("PASS credentialed verifier, actual restricted disposable login, cross-account and excess-membership denial");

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
assert.equal(await verifier.check(sa,ta,jwtA),false);
assert.equal(await verifier.check(sb,tb,jwtB),true);
assert.equal(fencedCheck(sa,A,ta),false);
assert.equal(fencedCheck(sb,B,tb),true);
assert.equal(await runtimeA.check(sa,ta,jwtA),false);
assert.equal(await runtimeB.check(sb,tb,jwtB),true);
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
assert.equal(fencedCheck(sb,B,tb),false);
const takeover=call("ctf_range_worker_acquire",[replacement,null]);
assert.equal(takeover.ok,true);assert.notEqual(takeover.fence_id,fence);
const inventory=call("ctf_range_worker_inventory",[replacement,takeover.fence_id]);
assert.equal(inventory.ok,true);assert.deepEqual(inventory.sessions.map(x=>x.id),[sb]);
assert.equal(fencedCheck(sb,B,tb),false);
assert.equal(fencedCheck(sb,B,tb,replacement,takeover.fence_id),false);
assert.equal(query("SELECT count(*) FROM eternyx_labs_assessment_private.runtime_access_binding WHERE worker_fence="+lit(fence)+";","postgres"),"2");
// Even an otherwise valid newly minted grant cannot restore access to
// the adopted runtime. The ledger still records the original fence.
// The legacy grant issuer is unchanged in this candidate.
const adoptedGrant="rx_"+randomBytes(32).toString("hex");
assert.equal(issue(B,sb,adoptedGrant).ok,true);
assert.equal(fencedCheck(sb,B,adoptedGrant,replacement,takeover.fence_id),false);
assert.equal(await runtimeB.check(sb,tb,jwtB),false);
assert.equal(await credentialB.check(sb,tb,authB),false);
assert.equal(await makeRuntimeVerifier(sb,replacement,takeover.fence_id).check(sb,adoptedGrant,jwtB),false);
console.log("PASS takeover for cleanup does not reauthorize old runtime or new grants");
assert.equal(call("ctf_range_worker_report",[owner,fence,sb,"stopped",null]),false);
assert.equal(call("ctf_range_worker_report",[replacement,takeover.fence_id,sb,"expired",null]),true);
assert.equal(check(sb,B,tb),false);assert.equal(await verifier.check(sb,tb,jwtB),false);assert.equal((await read(B,sb)).correct,6);
assert.equal(query("SELECT count(*) FROM public.ctf_range_sessions WHERE status IN ('queued','provisioning','running','stopping');"),"0");
assert.equal(query("SELECT count(*) FROM public.ctf_http_assessment_results;","postgres"),"2");
query("UPDATE public.ctf_range_provider SET enabled=false,ingress_approved=false,max_active_sessions=0,max_starts_per_24h=0,max_reserved_minutes_per_24h=0; UPDATE public.ctf_http_assessment_policy SET enabled=false;","postgres");
assert.equal(request(B).reason,"provider_offline");
console.log("PASS fenced takeover, simulated cleanup, expiry revocation and default-off restoration");
console.log(JSON.stringify({schema:"eternyx-composed-learner-rehearsal-v1",actualPostgresRpcVerified:true,
  actualEd25519Verification:true,actualHostVerifierAndSqlGrantCoreVerified:true,privateRuntimeFenceGrantCandidateVerified:true,composedRuntimeFencedLoopbackVerifier:true,composedPrivateFencedBrokerVerified:true,restrictedDisposableLoginVerifierExercised:true,syntheticAuthUsers:true,simulatedRuntimeEvidence:true,
  hostedIngressVerified:false,dedicatedHardwareVerified:false,productionReleaseReady:false}));
