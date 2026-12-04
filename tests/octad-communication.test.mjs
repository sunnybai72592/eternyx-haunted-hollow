import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import ts from 'typescript';
if (!globalThis.crypto) Object.defineProperty(globalThis,'crypto',{value:webcrypto});
const compile = (name) => ts.transpileModule(readFileSync(new URL('../src/core/octad/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const url = s => 'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const {createOctadChannel,artifactDigest,verifyArtifactDigest}=await import(url(compile('communication').replace(/from ['"]\.\/artifacts['"]/, 'from '+JSON.stringify(url(compile('artifacts'))))));
test('channel isolation, ordering, unsubscribe and close',()=>{
 const a=createOctadChannel('a'),b=createOctadChannel('b'),seen=[];
 const off=a.subscribe(e=>seen.push(e.sequence));
 b.subscribe(()=>assert.fail('foreign notification'));
 assert.equal(a.publish('artifact.created','id').failures,0);
 a.publish('artifact.updated','id');off();a.publish('artifact.deleted','id');
 assert.deepEqual(seen,[1,2]);a.close();assert.throws(()=>a.publish('artifact.created','id'));
});
test('listener failures and recursive publishing are bounded',()=>{
 const a=createOctadChannel('a');let count=0;
 a.subscribe(()=>a.publish('artifact.created','id'));a.subscribe(()=>count++);
 assert.equal(a.publish('artifact.created','id').failures,1);assert.equal(count,1);
 assert.throws(()=>a.publish('unknown','id'));
});
test('digest canonicalizes key order and detects changed payload',async()=>{
 const a={version:1,id:'a',engine:'nexus',kind:'snapshot',createdAt:'2026-12-02T00:00:00.000Z',parentIds:[],payload:{b:2,a:1}};
 const raw=JSON.stringify(a),hash=await artifactDigest(raw);
 assert.match(hash,/^[a-f0-9]{64}$/);
 assert.equal(await artifactDigest(JSON.stringify({...a,payload:{a:1,b:2}})),hash);
 assert.equal(await verifyArtifactDigest(JSON.stringify({...a,payload:{a:3,b:2}}),hash),false);
 assert.equal(await verifyArtifactDigest(raw,hash),true);
 await assert.rejects(()=>artifactDigest('{}'));
});

test('invalid subscribers fail admission and async listener rejection is contained',async()=>{
 const a=createOctadChannel('a');
 assert.throws(()=>a.subscribe(null));
 a.subscribe(async()=>{throw Error('listener rejected');});
 let delivered=0;
 a.subscribe(()=>{delivered++;});
 a.publish('artifact.created','id');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(delivered,1);
 a.close();
});
