#!/usr/bin/env node
import {preflightStagingHost} from "../infrastructure/cyber-range/ingress/staging-host-preflight.mjs";
if(process.argv.length!==3||process.argv[2]!=="--check-offline"){
 console.error("Offline staging preflight only. Use --check-offline; no connection or activation.");
 process.exitCode=2;
}else{
 const result=preflightStagingHost({
  projectRef:process.env.LABS_PREFLIGHT_PROJECT,
  ack:process.env.LABS_PREFLIGHT_ACK,
  credentialDir:process.env.LABS_PREFLIGHT_CREDENTIAL_DIR,
  caSha256:process.env.LABS_PREFLIGHT_CA_SHA256,
  psqlPath:process.env.LABS_PREFLIGHT_PSQL_PATH,
 });
 console.log(JSON.stringify(result));
 if(!result.ready)process.exitCode=1;
}
