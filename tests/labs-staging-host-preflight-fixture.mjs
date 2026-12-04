// Disposable local file fixtures only. No psql execution or database access.
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {mkdtempSync,copyFileSync,readFileSync,writeFileSync,chmodSync,rmSync} from "node:fs";
import path from "node:path";
import {preflightStagingHost,STAGING_PROJECT} from "../infrastructure/cyber-range/ingress/staging-host-preflight.mjs";
import {STAGING_DB_HOST} from "../infrastructure/cyber-range/ingress/staging-pg-tls-transport.mjs";
import {INGRESS_LOGIN} from "../infrastructure/cyber-range/ingress/staging-credentialed-verifier.mjs";
const [parent,caSource,psqlPath]=process.argv.slice(2);
const dir=mkdtempSync(path.join(parent,"offline-preflight-"));
try{
 chmodSync(dir,0o700);
 const ca=path.join(dir,"root.crt"),pass=path.join(dir,"pgpass");
 copyFileSync(caSource,ca);chmodSync(ca,0o600);
 const credential=[STAGING_DB_HOST,5432,"postgres",INGRESS_LOGIN,randomBytes(32).toString("hex")].join(":")+"\n";
 writeFileSync(pass,credential,{mode:0o600,flag:"wx"});
 const hash=()=>createHash("sha256").update(readFileSync(ca)).digest("hex");
 const config={projectRef:STAGING_PROJECT,ack:"OFFLINE_STAGING_PREFLIGHT_ONLY",credentialDir:dir,caSha256:hash(),psqlPath};
 const good=preflightStagingHost(config);
 assert.equal(good.ready,true);
 assert.equal(good.activationAuthorized,false);
 assert.equal(JSON.stringify(good).includes(credential.trim()),false);
 assert.equal(JSON.stringify(good).includes(dir),false);
 chmodSync(pass,0o644);assert.equal(preflightStagingHost(config).ready,false);chmodSync(pass,0o600);
 chmodSync(dir,0o755);assert.equal(preflightStagingHost(config).ready,false);chmodSync(dir,0o700);
 writeFileSync(pass,credential.replace(STAGING_DB_HOST,"localhost"));assert.equal(preflightStagingHost(config).ready,false);writeFileSync(pass,credential);
 writeFileSync(ca,"not a certificate");assert.equal(preflightStagingHost({...config,caSha256:hash()}).ready,false);
 copyFileSync(caSource,ca);assert.equal(preflightStagingHost(config).ready,true);
 console.log("PASS offline host preflight, file protections, CA validation, no activation or secret disclosure");
}finally{rmSync(dir,{recursive:true,force:true});}
