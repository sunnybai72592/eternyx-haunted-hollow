import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/core/octad/artifacts.ts', import.meta.url),'utf8');
const js = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {parseArtifact,serializeArtifact,artifactKey,engines} = await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const artifact = {version:1,id:'a1',engine:'nexus',kind:'snapshot',createdAt:'2026-12-02T00:00:00.000Z',parentIds:[],payload:{value:42}};
test('round trip',()=>assert.deepEqual(parseArtifact(serializeArtifact(artifact)),artifact));
test('reject invalid envelopes',()=>{
 for(const patch of [{version:2},{engine:'unknown'},{parentIds:['a1']},{parentIds:['b','b']},{owner:'foreign'},{createdAt:'yesterday'}]) assert.throws(()=>parseArtifact(JSON.stringify({...artifact,...patch})));
});
test('reject unsafe keys and resource limits',()=>{
 assert.throws(()=>parseArtifact(JSON.stringify(artifact).replace('"value":42','"__proto__":{}')));
 assert.throws(()=>parseArtifact(JSON.stringify({...artifact,payload:'x'.repeat(262145)})));
 assert.throws(()=>parseArtifact(JSON.stringify({...artifact,payload:JSON.parse('['.repeat(40)+'0'+']'.repeat(40))})));
 assert.throws(()=>parseArtifact(JSON.stringify(artifact).replace('42','1e999')));
});
test('namespace keys are distinct and validated',()=>{
 assert.notEqual(artifactKey('owner-a','a1'),artifactKey('owner-b','a1'));
 assert.throws(()=>artifactKey('../foreign','a1'));
});

test('engine registry is immutable and token inputs are not coerced',()=>{
 assert.equal(Object.isFrozen(engines),true);
 assert.throws(()=>engines.push('unknown'));
 assert.throws(()=>artifactKey(42,'a1'));
 assert.throws(()=>artifactKey('realm',{toString:()=> 'a1'}));
 assert.throws(()=>parseArtifact({toString:()=>JSON.stringify(artifact)}));
});
test('serializer rejects lossy or executable object representations',()=>{
 let called=0;
 const accessor={get value(){called++;return 1;}};
 const custom={toJSON(){called++;return 1;}};
 const sparse=new Array(1);
 const extra=[1];extra.extra=2;
 const hidden=Object.defineProperty({},'value',{value:1});
 const symbol={[Symbol('value')]:1};
 const cyclic={};cyclic.self=cyclic;
 for(const payload of [NaN,Infinity,-Infinity,-0,undefined,1n,()=>0,new Date(),accessor,custom,sparse,extra,hidden,symbol,cyclic,'😀'.repeat(100000)]) {
   assert.throws(()=>serializeArtifact({...artifact,payload}));
 }
 assert.equal(called,0);
 const payload=Object.assign(Object.create(null),{value:[1,null,true,'text']});
 assert.deepEqual(parseArtifact(serializeArtifact({...artifact,payload})).payload,{value:[1,null,true,'text']});
});
