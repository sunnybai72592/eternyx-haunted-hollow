import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {VERSION,CAPABILITIES,MODELS,validateRequest,selectOfflineRoute,validateUsage,validateResult} from '../supabase/functions/_shared/intelligence-contract.mjs';

const fixture=()=>JSON.parse(readFileSync(new URL('./fixtures/intelligence-contract-v1.json',import.meta.url),'utf8'));
const throws=(fn,code)=>assert.throws(fn,{message:code});
const unknown=()=>({inputTokens:null,outputTokens:null,costMicroUsd:null,source:'unknown'});

test('versioned fixture round trips without granting dispatch authority',()=>{
 const {request,result}=fixture();
 assert.equal(request.schema,VERSION);
 assert.deepEqual(validateRequest(request),request);
 assert.deepEqual(validateResult(request,result),result);
 assert.deepEqual(selectOfflineRoute(request),{schema:VERSION,requestId:request.requestId,modelId:'fixture-text',provider:'fixture',mode:'offline-fixture',externalDispatch:false,automaticFallback:false});
});

test('all real provider candidates remain dormant and pricing is unverified',()=>{
 const {request}=fixture();
 assert.equal(new Set(MODELS.map(m=>m.id)).size,MODELS.length);
 assert.equal(MODELS.filter(m=>m.status==='offline-fixture').length,1);
 assert.ok(Object.isFrozen(MODELS)&&MODELS.every(m=>Object.isFrozen(m)&&Object.isFrozen(m.capabilities)));
 for(const m of MODELS.filter(m=>m.provider!=='fixture')){
  assert.equal(m.status,'candidate');
  assert.equal(m.pricing,'unverified');
  for(const capability of m.capabilities){
   assert.ok(CAPABILITIES.includes(capability));
   throws(()=>selectOfflineRoute({...request,modelId:m.id,capability}),['text','structured-json','tool-proposals'].includes(capability)?'INTELLIGENCE_PROVIDER_DORMANT':'INTELLIGENCE_CAPABILITY_DEFERRED');
  }
 }
 throws(()=>selectOfflineRoute({...request,modelId:'unknown'}),'INTELLIGENCE_NO_ROUTE');
});

test('requests deny private data, positive budgets, unknown fields and old versions',()=>{
 const {request}=fixture();
 for(const patch of [{dataClass:'private'},{maxCostMicroUsd:1},{maxCostMicroUsd:-1},{apiKey:'synthetic-not-a-key'},{schema:'v0'},{maxOutputTokens:4097},{requestId:'bad/id'}]){
  throws(()=>validateRequest({...request,...patch}),'INTELLIGENCE_INVALID_REQUEST');
 }
});

test('bounded request messages reject nontext, role misuse and UTF-8 overflow',()=>{
 const {request}=fixture();
 for(const messages of [[{role:'tool',content:'x'}],[{role:'assistant',content:'x'}],[{role:'user',content:'x'},{role:'system',content:'x'},{role:'user',content:'y'}],[{role:'user',content:'é'.repeat(4097)}],[{role:'user',content:'x\0'}],[{role:'user',content:'\ud800'}],Array.from({length:5},()=>({role:'user',content:'x'.repeat(8192)}))]){
  throws(()=>validateRequest({...request,messages}),'INTELLIGENCE_INVALID_MESSAGE');
 }
 assert.doesNotThrow(()=>validateRequest({...request,messages:[{role:'system',content:'instruction'},{role:'user',content:'é'.repeat(4096)}]}));
});

test('output is bound to request identity, provider, model and output budget',()=>{
 const {request,result}=fixture();
 for(const patch of [{requestId:'other'},{modelId:'other'},{provider:'openrouter'},{status:'partial'},{reasoning:'private'}]){
  throws(()=>validateResult(request,{...result,...patch}),'INTELLIGENCE_INVALID_RESULT');
 }
 throws(()=>validateResult(request,{...result,usage:{...result.usage,outputTokens:65}}),'INTELLIGENCE_OUTPUT_BUDGET');
 throws(()=>validateResult(request,{...result,output:{kind:'text',text:' '}}),'INTELLIGENCE_INVALID_OUTPUT');
});

test('structured results accept bounded JSON objects and reject malformed or array payloads',()=>{
 const {request,result}=fixture();
 const q={...request,capability:'structured-json'};
 assert.equal(validateResult(q,{...result,output:{kind:'structured-json',json:'{"answer":5}'}}).output.json,'{"answer":5}');
 for(const json of ['{','[]','null','1','{"x":"'+ 'x'.repeat(32768)+'"}']){
  throws(()=>validateResult(q,{...result,output:{kind:'structured-json',json}}),'INTELLIGENCE_INVALID_JSON');
 }
});

test('tool proposals are inert, bounded and cannot include authorization fields',()=>{
 const {request,result}=fixture();
 const q={...request,capability:'tool-proposals'},proposal={id:'p1',name:'math.sum',argumentsJson:'{"values":[2,3]}'};
 const make=proposals=>({...result,output:{kind:'tool-proposals',proposals}});
 assert.deepEqual(validateResult(q,make([proposal])).output.proposals,[proposal]);
 throws(()=>validateResult(q,make([proposal,proposal])),'INTELLIGENCE_INVALID_TOOL_PROPOSAL');
 throws(()=>validateResult(q,make([{...proposal,approved:true}])),'INTELLIGENCE_INVALID_TOOL_PROPOSAL');
 throws(()=>validateResult(q,make([{...proposal,argumentsJson:'[]'}])),'INTELLIGENCE_INVALID_JSON');
 throws(()=>validateResult(q,make(Array(9).fill(proposal))),'INTELLIGENCE_INVALID_OUTPUT');
});

test('unknown usage is not free usage and simulated costs cannot be positive',()=>{
 const {request,result}=fixture();
 assert.deepEqual(validateUsage(unknown()),unknown());
 for(const v of [{...unknown(),costMicroUsd:0},{...result.usage,costMicroUsd:1},{...result.usage,inputTokens:-1},{...result.usage,outputTokens:0.5},{...result.usage,source:'provider'}]){
  throws(()=>validateUsage(v),'INTELLIGENCE_INVALID_USAGE');
 }
 throws(()=>validateResult(request,{...result,usage:unknown()}),'INTELLIGENCE_INVALID_RESULT');
});

test('failure outcomes are explicit; uncertain attempts cannot claim zero cost',()=>{
 const {request,result}=fixture();
 const failed={...result,status:'failed',output:null,usage:unknown(),error:{code:'timeout',outcome:'uncertain'}};
 assert.deepEqual(validateResult(request,failed),failed);
 throws(()=>validateResult(request,{...failed,usage:result.usage}),'INTELLIGENCE_INVALID_USAGE');
 throws(()=>validateResult(request,{...failed,error:{code:'network',outcome:'uncertain',retry:true}}),'INTELLIGENCE_INVALID_ERROR');
 throws(()=>validateResult(request,{...failed,error:{code:'unknown',outcome:'not-dispatched'}}),'INTELLIGENCE_INVALID_ERROR');
 throws(()=>validateResult(request,{...failed,output:result.output}),'INTELLIGENCE_INVALID_ERROR');
});

test('validated records are detached copies of parsed JSON fixtures',()=>{
 const {request,result}=fixture();
 const q=validateRequest(request),a=validateResult(request,result);
 q.messages[0].content='changed';a.output.text='changed';
 assert.notEqual(q.messages[0].content,request.messages[0].content);
 assert.notEqual(a.output.text,result.output.text);
});
