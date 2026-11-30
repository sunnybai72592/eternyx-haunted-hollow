import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('payment preparation is owner-bound and priced exclusively from accepted plan',async()=>{
 const s=await read('scripts/sql/services-staging-payment-preparation-candidate.sql');
 assert.match(s,/ALTER TABLE public\.service_payment_intents ENABLE ROW LEVEL SECURITY/);
 assert.match(s,/GRANT INSERT\(request_id,owner_id\) ON public\.service_payment_intents TO authenticated/);
 assert.match(s,/NEW\.amount_minor:=q\.amount_minor/);
 assert.match(s,/NEW\.quotation_id:=q\.quotation_id/);
 assert.match(s,/ON CONFLICT\(request_id\) DO NOTHING/);
 assert.match(s,/false AS checkout_enabled,false AS payment_verified/);
 assert.doesNotMatch(s,/GRANT (?:ALL|UPDATE|DELETE|TRUNCATE)|SECURITY DEFINER|DROP TRIGGER/i);
});
test('synthetic reconciliation remains private and amount/event checked',async()=>{
 const s=await read('scripts/sql/services-staging-payment-preparation-candidate.sql');
 assert.match(s,/ALTER TABLE eternyx_private\.service_payment_rehearsal_events ENABLE ROW LEVEL SECURITY/);
 assert.match(s,/REVOKE ALL ON eternyx_private\.service_payment_rehearsal_events FROM PUBLIC,anon,authenticated,service_role/);
 assert.match(s,/REVOKE ALL ON FUNCTION eternyx_private\.reconcile_service_payment_rehearsal\(text,uuid,text,text,integer,text\) FROM PUBLIC,anon,authenticated,service_role/);
 assert.match(s,/p_amount_minor IS DISTINCT FROM i\.amount_minor/);
 assert.match(s,/p_currency IS DISTINCT FROM i\.currency/);
 assert.match(s,/UNIQUE\(transaction_id,event_kind\)/);
 assert.match(s,/synthetic_duplicate/);
 assert.match(s,/Rehearsal refund requires matching capture/);
});
test('exact payment candidate is rehearsed in rollback-only networkless CI',async()=>{
 const w=await read('.github/workflows/services-pg17-disposable-replay.yml');
 assert.match(w,/--network none/);
 assert.match(w,/services-staging-payment-preparation-candidate\.sql/);
 assert.match(w,/services-phase53-disposable-payment-preparation\.sql/);
 const t=await read('docs/sql/eternyx/services-phase53-disposable-payment-preparation.sql');
 for(const m of ['unacknowledged plan prepared','client supplied financial amount','cross-account intent allowed','browser admin forged reconciliation','refund before capture','mismatched amount accepted','duplicate capture allowed','synthetic event bypassed delivery','closed request prepared','anonymous access allowed'])assert.ok(t.includes(m));
 assert.match(t,/ROLLBACK;/);
});
