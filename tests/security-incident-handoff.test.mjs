import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {exportIncidentDraft,importIncidentDraft,INCIDENT_HANDOFF_MAX_BYTES} from '../src/lib/securityIncidentHandoff.mjs';
const owner='11111111-1111-4111-8111-111111111111',foreign='22222222-2222-4222-8222-222222222222';
const target='owned.example.test';
const engagement={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',owner_id:owner,authorization_attested:true,authorization_attested_at:'2026-11-23T10:00:00Z',status:'authorized',scope_targets:[target,'excluded.example.test'],excluded_targets:['excluded.example.test']};
const incident={title:'Synthetic incident',type:'service_disruption',severity:'high',status:'resolved',commander:'On-call lead',affectedServices:'Example service',summary:'Analyst observation'};
const event={timestamp:'2026-11-30T10:30:00+03:00',action:'Reviewed synthetic observation',owner:'Analyst'};
const draft={incident,timeline:[event],completedActions:[0,2,2]};
const read=raw=>importIncidentDraft(raw,engagement,owner,target,randomUUID);
test('explicit handoff preserves analyst observations but never carries closure or completed actions',()=>{
 const raw=exportIncidentDraft(draft),out=read(raw);
 assert.deepEqual(JSON.parse(raw).completedActions,[0,2]);
 assert.equal(out.status,'open');assert.equal(out.priority,'high');assert.equal(out.closureNote,'');assert.deepEqual(out.evidenceIds,[]);
 assert.equal(out.timeline[0].occurredAt,'2026-11-30T07:30:00.000Z');
 assert.equal(out.timeline[0].description,event.action);
 assert.equal(out.timeline[0].type,'observation');
 assert.equal(out.actions.length,7);assert.ok(out.actions.every(a=>a.status==='open'));
 assert.match(out.actions[0].title,/Review reported completion/);assert.match(out.summary,/Reported response status: resolved/);
});
test('reject foreign, revoked, unscoped and excluded engagements',()=>{
 const raw=exportIncidentDraft(draft);
 for(const [e,o,t] of [[engagement,foreign,target],[{...engagement,status:'revoked'},owner,target],[engagement,owner,'excluded.example.test'],[engagement,owner,'other.example.test']])assert.throws(()=>importIncidentDraft(raw,e,o,t,randomUUID));
});
test('reject oversize, malformed and unsupported drafts without silent truncation',()=>{
 for(const raw of ['{','{}','x'.repeat(INCIDENT_HANDOFF_MAX_BYTES+1)])assert.throws(()=>read(raw));
 assert.throws(()=>exportIncidentDraft({...draft,timeline:Array(101).fill(event)}),/100/);
 assert.throws(()=>exportIncidentDraft({...draft,completedActions:[999]}),/checklist/i);
 assert.throws(()=>exportIncidentDraft({...draft,incident:{...incident,title:'New incident (draft)'}}),/specific/);
 assert.throws(()=>read(exportIncidentDraft({...draft,incident:{...incident,summary:'x'.repeat(4000)}})),/summary/i);
});
test('untrusted file identity, evidence and closure fields are ignored',()=>{
 const raw=JSON.parse(exportIncidentDraft(draft));
 Object.assign(raw,{ownerId:foreign,engagementId:foreign,target:'foreign.example.test',evidenceIds:[foreign],closureNote:'fake',status:'closed'});
 const out=read(JSON.stringify(raw));
 assert.equal(out.ownerId,undefined);assert.equal(out.target,undefined);assert.deepEqual(out.evidenceIds,[]);assert.equal(out.status,'open');
});
test('UI requires explicit import, rejects stale scope and never auto-saves',async()=>{
 const [src,dest]=await Promise.all(['IncidentResponsePlaybookWorkbench','SecurityInvestigationWorkspace'].map(name=>readFile(new URL('../src/pages/'+name+'.tsx',import.meta.url),'utf8')));
 assert.match(src,/onClick=\{exportDraft\}/);assert.match(src,/eternyx-incident-draft\.json/);
 assert.match(dest,/disabled=\{!allowed \|\| working\}/);
 assert.match(dest,/generation !== loadToken\.current/);
 assert.match(dest,/useAuthStore\.getState\(\)\.user\?\.id !== start\.userId/);
 const importer=dest.slice(dest.indexOf('const importDraft ='),dest.indexOf('const editCase ='));
 assert.match(importer,/setDirty\(true\)/);assert.doesNotMatch(importer,/supabase\.|await save\(/);
});
