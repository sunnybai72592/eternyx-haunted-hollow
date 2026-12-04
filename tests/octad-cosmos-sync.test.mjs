import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const compile=n=>ts.transpileModule(readFileSync(new URL('../src/features/spatial-universe/'+n+'.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const {mergeUniverseWorld}=await import(url(compile('merge').replace(/from ['"]\.\/kernel['"]/, 'from '+JSON.stringify(url(compile('kernel'))))));
const {openCosmosSync}=await import(url(compile('localSync')));
const n=(id,title=id)=>({id,title,kind:'note',ref:null,content:'',x:0,y:0,width:200,height:100});
const w=(nodes=[],edges=[])=>({version:1,nodes,edges});
test('disjoint changes merge deterministically in either direction',()=>{
 const b=w([n('a'),n('b')]),l=w([n('a','local'),n('b'),n('c')]),r=w([n('a'),n('b','remote'),n('d')]);
 const m=mergeUniverseWorld(b,l,r);
 assert.equal(m.ok,true);assert.deepEqual(m.world.nodes.map(x=>x.title),['local','remote','c','d']);
 assert.deepEqual(mergeUniverseWorld(b,r,l),m);assert.equal(b.nodes[0].title,'a');
});
test('overlapping edits, delete/edit and conflicting creation are not overwritten',()=>{
 const b=w([n('a')]);
 for(const [base,l,r] of [[b,w([n('a','left')]),w([n('a','right')])],[b,w(),w([n('a','right')])],[w(),w([n('a','left')]),w([n('a','right')])]]){
   assert.deepEqual(mergeUniverseWorld(base,l,r),{ok:false,conflicts:['node:a']});
 }
 assert.equal(mergeUniverseWorld(b,w(),w()).ok,true);
});
test('combined graph invariants and quotas remain enforced',()=>{
 const b=w([n('a'),n('b')]);
 const l=w([n('a')]),r=w(b.nodes,[{id:'link',from:'a',to:'b'}]);
 assert.equal(mergeUniverseWorld(b,l,r).ok,false);
 const x=w(Array.from({length:70},(_,i)=>n('x'+i))),y=w(Array.from({length:70},(_,i)=>n('y'+i)));
 assert.equal(mergeUniverseWorld(w(),x,y).ok,false);
});
test('broadcast hints are scope-bound and not payloads or mutation commands',()=>{
 const prev=globalThis.BroadcastChannel,instances=[];
 class Mock{
   constructor(name){this.name=name;this.sent=[];instances.push(this);}
   postMessage(data){this.sent.push(data);}
   close(){this.closed=true;}
 }
 globalThis.BroadcastChannel=Mock;
 try{
   let hints=0;const a=openCosmosSync('guest',()=>hints++),b=openCosmosSync('other',()=>{});
   assert.notEqual(instances[0].name,instances[1].name);
   a.announce();assert.deepEqual(instances[0].sent,['cosmos-world-saved-v1']);
   instances[0].onmessage({data:{world:{}}});assert.equal(hints,0);
   instances[0].onmessage({data:'cosmos-world-saved-v1'});assert.equal(hints,1);
   a.close();a.announce();assert.equal(instances[0].closed,true);assert.equal(instances[0].sent.length,1);
   b.close();assert.throws(()=>openCosmosSync('../x',()=>{}));
 }finally{globalThis.BroadcastChannel=prev;}
});
