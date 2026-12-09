import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {projectOfflineChatInput,projectOfflineChatOutput} from '../supabase/functions/_shared/intelligence-chat-compat.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const fixture=()=>JSON.parse(read('tests/fixtures/intelligence-contract-v1.json').toString('utf8'));
const gitBlob=buffer=>createHash('sha1').update('blob '+buffer.length+'\0').update(buffer).digest('hex');

test('Universe contract and fixtures match the reviewed Agent Git blobs',()=>{
 assert.equal(gitBlob(read('supabase/functions/_shared/intelligence-contract.mjs')),'600e5b0c7efc0245c2257cc777fceb2ca488dba1');
 assert.equal(gitBlob(read('tests/fixtures/intelligence-contract-v1.json')),'6a696f5264c12be9f961bef6b3dc9c3c93783a6d');
 const testSource=read('tests/intelligence-contract.test.mjs').toString('utf8');
 const restored=testSource.replace('../supabase/functions/_shared/intelligence-contract.mjs','../src/intelligence-contract.mjs');
 assert.notEqual(restored,testSource);
 assert.equal(gitBlob(Buffer.from(restored)),'2d18f79048b16087da6c209e029b0904d0ae80e6');
});

test('canonical synthetic text fixture maps to legacy chat shape',()=>{
 const {request,result}=fixture();
 assert.deepEqual(projectOfflineChatInput(request),{systemPrompt:'',userMessage:'Return a synthetic greeting.',chatHistory:[]});
 assert.equal(projectOfflineChatOutput(request,result),'Hello fixture');
});

test('optional system prompt and history preserve exact ordering and content',()=>{
 const {request}=fixture();
 const messages=[{role:'system',content:'Synthetic instruction'},{role:'user',content:'Earlier'},{role:'assistant',content:'Earlier reply'},{role:'user',content:'Next'}];
 const projected=projectOfflineChatInput({...request,messages});
 assert.deepEqual(projected,{systemPrompt:'Synthetic instruction',userMessage:'Next',chatHistory:messages.slice(1,3)});
 projected.chatHistory[0].content='changed';
 assert.equal(messages[1].content,'Earlier');
});

test('legacy projection refuses structured JSON, tool proposals and deferred modalities',()=>{
 const {request,result}=fixture();
 for(const capability of ['structured-json','tool-proposals']){
  assert.throws(()=>projectOfflineChatInput({...request,capability}),{message:'INTELLIGENCE_LEGACY_TEXT_ONLY'});
  assert.throws(()=>projectOfflineChatOutput({...request,capability},result),{message:'INTELLIGENCE_LEGACY_TEXT_ONLY'});
 }
 for(const capability of ['embedding','reranking','speech-to-text','text-to-speech']){
  assert.throws(()=>projectOfflineChatInput({...request,capability}),{message:'INTELLIGENCE_CAPABILITY_DEFERRED'});
 }
});

test('legacy shape cannot bypass dormant-provider, data and cost restrictions',()=>{
 const {request}=fixture();
 for(const modelId of ['muse-ember','groq-chat','ollama-local']){
  assert.throws(()=>projectOfflineChatInput({...request,modelId}),{message:'INTELLIGENCE_PROVIDER_DORMANT'});
 }
 for(const patch of [{dataClass:'private'},{maxCostMicroUsd:1},{apiKey:'fixture-placeholder'}]){
  assert.throws(()=>projectOfflineChatInput({...request,...patch}),{message:'INTELLIGENCE_INVALID_REQUEST'});
 }
});

test('failure or mismatched response cannot become successful legacy text',()=>{
 const {request,result}=fixture();
 const failed={...result,status:'failed',output:null,usage:{source:'unknown',inputTokens:null,outputTokens:null,costMicroUsd:null},error:{code:'timeout',outcome:'uncertain'}};
 assert.throws(()=>projectOfflineChatOutput(request,failed),{message:'INTELLIGENCE_LEGACY_INCOMPLETE'});
 assert.throws(()=>projectOfflineChatOutput(request,{...result,provider:'groq'}),{message:'INTELLIGENCE_INVALID_RESULT'});
 assert.throws(()=>projectOfflineChatOutput(request,{...result,usage:{...result.usage,outputTokens:65}}),{message:'INTELLIGENCE_OUTPUT_BUDGET'});
});
