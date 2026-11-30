import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('Phase52 planning is append-only and participant private',async()=>{
 const sql=await read('scripts/sql/services-staging-order-planning-candidate.sql');
 for(const t of ['service_order_plans','service_order_milestones','service_order_plan_acknowledgements'])assert.match(sql,new RegExp('ALTER TABLE public\\.'+t+' ENABLE ROW LEVEL SECURITY'));
 assert.match(sql,/REVOKE ALL ON public\.service_order_plans,public\.service_order_milestones,public\.service_order_plan_acknowledgements FROM PUBLIC,anon,authenticated,service_role/);
 assert.doesNotMatch(sql,/GRANT (?:ALL|UPDATE|DELETE|TRUNCATE)|SECURITY DEFINER/i);
 assert.match(sql,/a\.id=NEW\.acceptance_id AND a\.acknowledged/);
 assert.match(sql,/a\.owner_id=r\.user_id/);
 assert.match(sql,/WITH\(security_invoker=true\)/);
 assert.match(sql,/'awaiting_payment_verification'/);
 assert.doesNotMatch(sql,/DROP TRIGGER|CREATE OR REPLACE FUNCTION eternyx_private\.prevent_unverified_service_delivery/i);
});
test('Phase52 same commercial lock, exact milestone count and frozen acknowledged plan',async()=>{
 const sql=await read('scripts/sql/services-staging-order-planning-candidate.sql');
 assert.equal(sql.match(/pg_advisory_xact_lock\(pg_catalog\.hashtextextended\('services-commercial-quote:'/g)?.length,4);
 assert.equal(sql.match(/current_setting\('transaction_isolation'\)<>'read committed'/g)?.length,4);
 assert.match(sql,/NEW\.milestone_count IS DISTINCT FROM actual_count/);
 assert.match(sql,/actual_count=0/);
 assert.match(sql,/NEW\.acknowledged IS DISTINCT FROM true/);
 assert.match(sql,/UNIQUE\(request_id,position\)/);
 assert.match(sql,/Closed order plan cannot be reopened/);
});
test('Phase52 replay and rollback-only SQL role acceptance are wired',async()=>{
 const w=await read('.github/workflows/services-pg17-disposable-replay.yml');
 assert.match(w,/--network none/);
 assert.match(w,/services-staging-order-planning-candidate\.sql/);
 assert.match(w,/services-phase52-disposable-order-planning\.sql/);
 assert.match(w,/tests\/services-phase52-order-planning\.test\.mjs/);
 const s=await read('docs/sql/eternyx/services-phase52-disposable-order-planning.sql');
 for(const m of ['unaccepted order created','cross-request order created','empty plan acknowledged','cross-account acknowledgement allowed','stale milestone count accepted','acknowledged plan extended','plan bypassed delivery gate','closed plan reopened','anonymous plan read allowed','auditor plan read allowed'])assert.ok(s.includes(m));
 assert.match(s,/ROLLBACK;/);
});
