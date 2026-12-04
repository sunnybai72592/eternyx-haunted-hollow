import test from "node:test";
import assert from "node:assert/strict";
import {createStagingPgTlsQuery,createLoopbackPgTlsTestQuery,STAGING_DB_HOST} from "../infrastructure/cyber-range/ingress/staging-pg-tls-transport.mjs";
test("staging destination fixed and arbitrary executable or missing credentials refused",()=>{
 assert.equal(STAGING_DB_HOST,"db.mhodwvypfbxafamkrgsk.supabase.co");
 for(const config of [{},{psqlPath:"/bin/sh",credentialDir:"/tmp",caSha256:"a".repeat(64)},{credentialDir:"relative",caSha256:"a".repeat(64)}])
  assert.throws(()=>createStagingPgTlsQuery(config));
 assert.throws(()=>createLoopbackPgTlsTestQuery({port:0}));
});
