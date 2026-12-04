import test from "node:test";
import assert from "node:assert/strict";
import {preflightStagingHost,STAGING_PROJECT} from "../infrastructure/cyber-range/ingress/staging-host-preflight.mjs";
const config={projectRef:STAGING_PROJECT,ack:"OFFLINE_STAGING_PREFLIGHT_ONLY",credentialDir:"/nonexistent/labs",caSha256:"a".repeat(64),psqlPath:"/usr/lib/postgresql/17/bin/psql"};
test("offline host preflight refuses missing, foreign, unexpected or unsafe configurations without disclosure",()=>{
 for(const input of [null,{},config,{...config,projectRef:"production"},{...config,ack:"activate"},{...config,host:"localhost"},{...config,credentialDir:"relative"},{...config,psqlPath:"/bin/sh"},{...config,caSha256:"invalid"}]){
  const r=preflightStagingHost(input);
  assert.deepEqual(r,{schema:"eternyx.labs.host-preflight.v1",ready:false,offline:true,activationAuthorized:false,reason:"configuration-or-host-check-failed"});
 }
});
