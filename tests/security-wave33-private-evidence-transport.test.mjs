import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createPrivateEvidenceTransport} from '../src/lib/privateEvidenceTransport.mjs';
const owner='11111111-1111-4111-8111-111111111111',engagement='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333';
const record={id,owner_id:owner,engagement_id:engagement,storage_path:owner+'/'+engagement+'/fixture.json',file_size:3};
const token='test-token',session={user:{id:owner},access_token:token};
const config={mediated:true,baseUrl:'https://staging.example.invalid',publicKey:'sb_publishable_fixture',getSession:()=>session,randomId:()=>id};
const bytes=(body='abc')=>new Response(body,{headers:{'content-type':'application/octet-stream','cache-control':'private, no-store'}});
const forbidden=()=>{throw Error('legacy fallback invoked');};
test('gateway download uses evidence id and bounded bytes, not object path or legacy callback',async()=>{
 const client=createPrivateEvidenceTransport({...config,fetcher:async(url,opts)=>{
  assert.equal(url,config.baseUrl+'/functions/v1/security-evidence-gateway');
  assert.equal(opts.headers['x-evidence-id'],id);assert.equal(opts.headers.Authorization,'Bearer '+token);
  assert.equal(opts.redirect,'error');return bytes();
 }});
 assert.equal(await (await client.download(record,owner,engagement,forbidden)).data.text(),'abc');
});
test('gateway failures, wrong type, caching and wrong sizes never fall back',async()=>{
 for(const result of [()=>new Response('{}',{status:503}),()=>new Response('abc'),()=>new Response('abc',{headers:{'content-type':'application/octet-stream'}}),()=>bytes('ab'),()=>bytes('abcd')]){
  let legacy=0;const client=createPrivateEvidenceTransport({...config,fetcher:async()=>result()});
  await assert.rejects(client.download(record,owner,engagement,()=>{legacy++;}));assert.equal(legacy,0);
 }
});
test('foreign metadata and changed sessions fail closed; legacy only when explicitly disabled',async()=>{
 let calls=0;
 const client=createPrivateEvidenceTransport({...config,fetcher:async()=>{calls++;return bytes();}});
 for(const row of [{...record,owner_id:engagement},{...record,engagement_id:owner},{...record,storage_path:owner+'/'+engagement+'/../bad'},{...record,file_size:0}])await assert.rejects(client.download(row,owner,engagement,forbidden));
 assert.equal(calls,0);
 let active=session;
 const stale=createPrivateEvidenceTransport({...config,getSession:()=>active,fetcher:async()=>{active={...session,access_token:'changed'};return bytes();}});
 await assert.rejects(stale.download(record,owner,engagement,forbidden));
 const legacy=createPrivateEvidenceTransport({...config,mediated:false,fetcher:forbidden});
 assert.equal(await (await legacy.download(record,owner,engagement,async()=>({data:new Blob(['abc']),error:null}))).data.text(),'abc');
 await assert.rejects(legacy.download(record,owner,engagement,async()=>({data:new Blob(['abcd']),error:null})));
});
test('upload requires exact registration receipt and preserves private snapshot marker',async()=>{
 const file=new File(['abc'],'fixture.json',{type:'application/json'}),marker='ETERNYX private security investigation v1';
 const client=createPrivateEvidenceTransport({...config,fetcher:async(url,opts)=>{
  assert.equal(opts.headers['x-evidence-id'],engagement);
  assert.equal(opts.headers['x-evidence-request-id'],id);
  assert.equal(decodeURIComponent(opts.headers['x-evidence-description']),marker);
  assert.equal(opts.body,file);return new Response(JSON.stringify({code:'registered'}),{status:201});
 }});
 await client.upload(owner,engagement,file,marker);
 for(const [status,code] of [[201,'unknown'],[409,'registration-unconfirmed'],[200,'registered']]){
  const invalid=createPrivateEvidenceTransport({...config,fetcher:async()=>new Response(JSON.stringify({code}),{status})});
  await assert.rejects(invalid.upload(owner,engagement,file,marker));
 }
});
test('all six private evidence surfaces share one mediated download boundary',async()=>{
 const paths=['pages/SecurityCaseWorkspace.tsx','pages/SecurityInvestigationWorkspace.tsx','pages/SecurityEvidenceProvenance.tsx','pages/SecurityCaseIntelligence.tsx','pages/SecurityUnifiedCaseWorkspace.tsx','components/pentest/PentestEvidencePanel.tsx'];
 for(const path of paths){
  const source=await readFile(new URL('../src/'+path,import.meta.url),'utf8');
  assert.match(source,/from "@\/lib\/privateEvidenceClient"/);
  const direct=source.split('\n').filter(l=>l.includes('storage.from("pentest-evidence").download('));
  assert.ok(direct.length>0);
  assert.ok(direct.every(l=>l.includes('downloadPrivateEvidence(')&&l.includes('() => supabase.storage')));
  if(/CaseWorkspace\.tsx|InvestigationWorkspace\.tsx|PentestEvidencePanel\.tsx/.test(path)&&!path.includes('Unified')){
   assert.match(source,/if \(MEDIATED_EVIDENCE\)/);assert.match(source,/await uploadPrivateEvidence\(/);
  }
 }
});
