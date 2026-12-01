// Actual disposable loopback TLS fixture; no hosted connections.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,chmodSync,copyFileSync,renameSync,symlinkSync,linkSync,unlinkSync} from "node:fs";
import path from "node:path";
import {createLoopbackPgTlsTestQuery,createStagingPgTlsQuery} from "../infrastructure/cyber-range/ingress/staging-pg-tls-transport.mjs";
import {PRIVATE_GRANT_SQL,INGRESS_LOGIN} from "../infrastructure/cyber-range/ingress/staging-credentialed-verifier.mjs";
const [dir,portText,psqlPath,badCA]=process.argv.slice(2),port=Number(portText);
const ca=path.join(dir,"root.crt"),pass=path.join(dir,"pgpass");
const original=readFileSync(ca),originalPass=readFileSync(pass);
const sha=buf=>createHash("sha256").update(buf).digest("hex");
const config={port,credentialDir:dir,psqlPath,caSha256:sha(original)};
const query=createLoopbackPgTlsTestQuery(config);
const S="123e4567-e89b-42d3-a456-426614174001",A="11111111-1111-4111-8111-111111111111",F="22222222-2222-4222-8222-222222222222";
const args=[S,A,"a".repeat(64),"operator-ci",F,"cr-"+S.replaceAll("-","")];
const check=(q=query,a=args,s=new AbortController().signal)=>q(PRIVATE_GRANT_SQL,a,s).then(x=>x.rows[0].authorized);
assert.equal(await check(),true);
assert.equal(await check(query,[...args.slice(0,2),"b".repeat(64),...args.slice(3)]),false);
assert.equal(await query("SELECT true",args,new AbortController().signal).then(x=>x.rows[0].authorized),false);
assert.equal(await check(query,[...args.slice(0,3),"bad\\g",...args.slice(4)]),false);
const controller=new AbortController();controller.abort();
assert.equal(await check(query,args,controller.signal),false);
assert.throws(()=>createStagingPgTlsQuery(config)); // loopback password file cannot be reused for staging
chmodSync(pass,0o644);assert.equal(await check(),false);chmodSync(pass,0o600);
writeFileSync(pass,originalPass.toString().replace(/[a-f0-9]{64}\n$/,"f".repeat(64)+"\n"));
assert.equal(await check(),false);writeFileSync(pass,originalPass);
copyFileSync(badCA,ca);assert.equal(await check(),false); // pin mismatch
const untrusted=createLoopbackPgTlsTestQuery({...config,caSha256:sha(readFileSync(ca))});
assert.equal(await check(untrusted),false); // real untrusted cert rejection
writeFileSync(ca,original);
assert.equal(await check(),true);
// The first call reserves the process slot synchronously; a concurrent
 // caller must be denied, not queued or allowed to start another process.
 const first=check();
 assert.equal(await check(),false);
 assert.equal(await first,true);
 // Cancellation after launch must deny and release the slot after close.
 const active=new AbortController();
 const cancelled=check(query,args,active.signal);
 active.abort();
 assert.equal(await cancelled,false);
 assert.equal(await check(),true);
 // Reject credential aliasing, broad directory permissions, and wildcard
 // or multi-entry credentials before invoking native psql.
 const saved=pass+".saved";
 renameSync(pass,saved);
 try{
  symlinkSync(saved,pass);
  try{assert.equal(await check(),false);}finally{unlinkSync(pass);}
  linkSync(saved,pass);
  try{assert.equal(await check(),false);}finally{unlinkSync(pass);}
 }finally{renameSync(saved,pass);}
 chmodSync(dir,0o755);
 try{assert.equal(await check(),false);}finally{chmodSync(dir,0o700);}
 try{
  writeFileSync(pass,originalPass.toString().replace(/^localhost:/,"*:"));
  assert.equal(await check(),false);
  writeFileSync(pass,Buffer.concat([originalPass,originalPass]));
  assert.equal(await check(),false);
 }finally{writeFileSync(pass,originalPass);}
 assert.equal(await check(),true);
 console.log("PASS concurrent denial, in-flight cancellation, credential alias/wildcard rejection and recovery");

console.log("PASS actual native parameter binding, restricted login, verify-full TLS, bad CA/password and file permission denial");
