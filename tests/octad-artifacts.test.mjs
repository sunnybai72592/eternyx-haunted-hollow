import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/core/octad/artifacts.ts', import.meta.url),'utf8');
const js = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {parseArtifact,serializeArtifact,artifactKey} = await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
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
