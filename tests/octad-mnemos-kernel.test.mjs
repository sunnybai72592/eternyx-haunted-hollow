import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const js=ts.transpileModule(readFileSync(new URL('../src/features/semantic-memory/memoryKernel.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {createMemoryLibrary,parseMemoryLibrary,applyMemoryCommand,createMemoryIndex,MNEMOS_LIMITS}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const d=(id,title,text,patch={})=>({id,title,text,sourceId:null,sourceDigest:null,...patch});
const library=(docs)=>docs.reduce((a,document)=>applyMemoryCommand(a,{type:'add',document}),createMemoryLibrary());
test('immutable admission, explicit replacement and deletion',()=>{
 const a=library([d('a','Corrosion','Steel corrosion')]);
 const b=applyMemoryCommand(a,{type:'replace',document:d('a','Protection','Cathodic protection')});
 assert.equal(a.documents[0].title,'Corrosion');assert.equal(b.documents[0].title,'Protection');
 assert.ok(Object.isFrozen(b.documents[0]));
 assert.deepEqual(parseMemoryLibrary(JSON.stringify(b)),b);
 assert.equal(applyMemoryCommand(b,{type:'remove',id:'a'}).documents.length,0);
 assert.throws(()=>applyMemoryCommand(a,{type:'add',document:a.documents[0]}));
});
test('bounded strict input and provenance pairs',()=>{
 for(const bad of [{id:'../x'},{text:''},{title:' '},{text:'x'.repeat(4097)},{sourceId:'source'},{sourceDigest:'a'.repeat(64)},{extra:true}])assert.throws(()=>library([d('a','title','text',bad)]));
 assert.equal(library([d('a','title','text',{sourceId:'source',sourceDigest:'a'.repeat(64)})]).documents[0].sourceId,'source');
 assert.throws(()=>parseMemoryLibrary('{"version":1,"documents":[],"__proto__":{}}'));
 assert.throws(()=>library(Array.from({length:65},(_,i)=>d('n'+i,'title','text'))));
 assert.throws(()=>library(Array.from({length:40},(_,i)=>d('n'+i,'title','😀'.repeat(2000)))),/large/);
});
test('ranked local search, exact excerpts and Unicode normalization',()=>{
 const a=library([d('b','Other','steel corrosion'),d('a','Corrosion','Intro '+ 'x '.repeat(200)+'steel corrosion'),d('c','ＣＡＴ','cat notes')]);
 const idx=createMemoryIndex(a);
 const hits=idx.search('CORROSION');
 assert.deepEqual(hits.map(h=>h.id),['a','b']);
 const h=hits[0],source=a.documents.find(d=>d.id===h.id);
 assert.equal(h.excerpt,source.text.slice(h.start,h.end));assert.match(h.excerpt,/corrosion/);
 assert.equal(idx.search('cat')[0].id,'c');assert.deepEqual(idx.search('[.*'),[]);
 assert.throws(()=>idx.search('x',21));idx.close();assert.throws(()=>idx.search('cat'),/closed/);
});
test('deterministic lexical similarity and removal on rebuilt index',()=>{
 const a=library([d('a','steel','steel corrosion'),d('b','steel','steel corrosion'),d('c','banana','fruit')]);
 const idx=createMemoryIndex(a);
 assert.deepEqual(idx.relationships(.8),[{from:'a',to:'b',similarity:1}]);
 const next=applyMemoryCommand(a,{type:'remove',id:'a'});idx.close();
 const rebuilt=createMemoryIndex(next);
 assert.deepEqual(rebuilt.relationships(.8),[]);assert.deepEqual(rebuilt.search('steel').map(h=>h.id),['b']);
 assert.throws(()=>rebuilt.relationships(0));rebuilt.close();
});
