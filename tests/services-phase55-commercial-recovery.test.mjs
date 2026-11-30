import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateManifest,verifyCommercialPlan,gitBlobSha} from '../scripts/services-phase55-pinned-commercial-plan.mjs';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('exact commercial source hashes and staging-only manifest are verified',async()=>{
 const m=JSON.parse(await read('scripts/services-phase55-commercial-manifest.json'));
 assert.equal(validateManifest(m),true);
 const p=await verifyCommercialPlan();
 assert.equal(p.verifiedCandidateCount,4);
 assert.equal(p.stagingDeploymentAuthorized,false);
 assert.equal(p.productionDeploymentAuthorized,false);
 assert.equal(p.checkoutEnabled,false);
 assert.equal(gitBlobSha(Buffer.from('abc')),'f2ba8f84ab5c1bce84a7b441cb1959cfc7093b7f');
 for(const patch of [{target:'wcncuarekaofmfurbtbh'},{productionDeploymentAuthorized:true},{requiresSeparateExplicitStagingApproval:false},{liveCheckoutAuthorized:true},{steps:[...m.steps].reverse()}]){
  assert.throws(()=>validateManifest({...m,...patch}),/commercial_manifest/);
 }
 const changed=structuredClone(m);changed.steps[0].gitBlobSha='0'.repeat(40);
 assert.throws(()=>validateManifest(changed),/commercial_manifest_mismatch/);
});
test('recovery uses isolated actual dump/restore and compares data and ACL catalog',async()=>{
 const w=await read('.github/workflows/services-pg17-disposable-replay.yml');
 for(const marker of ['--network none','pg_dump -U postgres -Fc -d services_phase44','createdb -U postgres -T template0 services_phase55_recovered','pg_restore -U postgres --exit-on-error --single-transaction','cmp "$RUNNER_TEMP/services-phase55-before.txt" "$RUNNER_TEMP/services-phase55-after.txt"','cmp "$RUNNER_TEMP/services-phase55-before.json" "$RUNNER_TEMP/services-phase55-after.json"','services-phase55-recovered-base.txt'])assert.ok(w.includes(marker));
 const s=await read('docs/sql/eternyx/services-phase55-readonly-commercial-verdict.sql');
 for(const marker of ['exact_relation_presence','tables_rls','views_invoker','denied_role_relation_access','authenticated_column_boundary','invoker_routine_config','denied_role_routine_access','exact_routine_execution','enabled_commercial_and_delivery_guards','commercial_policy_count'])assert.ok(s.includes(marker));
 assert.match(s,/count\(\*\)=17/);
 const f=await read('docs/sql/eternyx/services-phase55-disposable-recovery-fingerprint.sql');
 assert.equal(f.match(/ AS row_digest FROM /g)?.length,14);
 assert.match(f,/DISPOSABLE SYNTHETIC DATABASE ONLY/);
});

test('recovery block contains exactly one intact rollback assertion and no duplicated workflow suffix',async()=>{
 const w=await read('.github/workflows/services-pg17-disposable-replay.yml');
 assert.equal(w.split('echo "PASS: Phase44 exact seedless candidate').length,2);
 assert.equal(w.split('# No Supabase secrets').length,2);
 assert.ok(w.includes("test \"$(grep -c '^ROLLBACK;$' docs/sql/eternyx/services-phase54-disposable-delivery-review.sql)\" -eq 1"));
 assert.ok(w.includes("sed 's/^ROLLBACK;$/COMMIT;/' docs/sql/eternyx/services-phase54-disposable-delivery-review.sql"));
 const block=w.split('      - name: Replay Services chain against disposable network-isolated PostgreSQL')[1];
 assert.ok(block);
 const lines=block.split('\n');
 const start=lines.findIndex(l=>l.trim()==='run: |')+1;
 assert.ok(start>0);
 for(const l of lines.slice(start,lines.findIndex((l,i)=>i>start&&l.startsWith('      # No Supabase secrets')))){
  assert.ok(!l.trim()||l.startsWith('          '),'broken YAML shell indentation');
 }
});
