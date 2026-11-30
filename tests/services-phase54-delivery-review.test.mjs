import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('Phase54 artifacts, responses and rehearsal admissions are scoped and immutable',async()=>{
 const s=await read('scripts/sql/services-staging-delivery-review-candidate.sql');
 for(const t of ['service_delivery_rehearsal_admissions','service_delivery_review_versions','service_delivery_review_responses'])assert.match(s,new RegExp('ALTER TABLE public\\.'+t+' ENABLE ROW LEVEL SECURITY'));
 assert.match(s,/REVOKE ALL ON public\.service_delivery_rehearsal_admissions,public\.service_delivery_review_versions,public\.service_delivery_review_responses FROM PUBLIC,anon,authenticated,service_role/);
 assert.doesNotMatch(s,/GRANT (?:ALL|UPDATE|DELETE|TRUNCATE)|GRANT INSERT[^;]*ON public\.service_delivery_rehearsal_admissions|SECURITY DEFINER|DROP TRIGGER/i);
 assert.match(s,/NEW\.content_sha256:=pg_catalog\.encode\(pg_catalog\.sha256/);
 assert.match(s,/octet_length\(body\) BETWEEN 20 AND 65536/);
 assert.match(s,/false AS real_delivery_authorized,false AS completion_verified/);
});
test('Phase54 exact version decisions, serialized admission and preserved payment gate',async()=>{
 const s=await read('scripts/sql/services-staging-delivery-review-candidate.sql');
 assert.equal(s.match(/pg_advisory_xact_lock\(pg_catalog\.hashtextextended\('services-commercial-quote:'/g)?.length,2);
 assert.equal(s.match(/p\.payment_state='awaiting_provider_approval' AND NOT p\.checkout_enabled AND NOT p\.payment_verified/g)?.length,2);
 assert.match(s,/latest IS DISTINCT FROM NEW\.version_id/);
 assert.match(s,/r\.decision='request_revision'/);
 assert.match(s,/version_id uuid NOT NULL UNIQUE/);
 assert.match(s,/WITH\(security_invoker=true\)/);
});
test('exact delivery rehearsal candidate and actual role tests run in networkless PG17',async()=>{
 const w=await read('.github/workflows/services-pg17-disposable-replay.yml');
 assert.match(w,/--network none/);
 assert.match(w,/services-staging-delivery-review-candidate\.sql/);
 assert.match(w,/services-phase54-disposable-delivery-review\.sql/);
 const s=await read('docs/sql/eternyx/services-phase54-disposable-delivery-review.sql');
 for(const m of ['customer admitted own rehearsal','administrator admitted rehearsal','unadmitted artifact published','admin impersonated owner','cross-account artifact leak','stale acceptance allowed','accepted artifact superseded','immutable artifact mutated','rehearsal bypassed completion gate','anonymous artifact access','auditor artifact access'])assert.ok(s.includes(m));
 assert.match(s,/ROLLBACK;/);
});
