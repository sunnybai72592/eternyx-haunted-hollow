import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const compile=name=>ts.transpileModule(readFileSync(new URL('../src/features/spatial-universe/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const {fitNodes,findNodes,detailLevel,parseBookmarks,addBookmark,BOOKMARK_LIMIT}=await import(url(compile('navigation').replace(/from ['"]\.\/kernel['"]/, 'from '+JSON.stringify(url(compile('kernel'))))));
const node=(id,x,y)=>({id,title:id,kind:'note',ref:null,content:'',x,y,width:200,height:100});
test('fit handles empty, negative coordinates and worlds wider than the minimum zoom',()=>{
 assert.equal(fitNodes([],300,440).fits,true);
 const nodes=[node('alpha',-300,-100),node('beta',200,100)];
 const v=fitNodes(nodes,800,600);
 assert.ok(v.fits);
 for(const n of nodes){assert.ok(n.x*v.camera.zoom+v.camera.x>=0);assert.ok((n.x+n.width)*v.camera.zoom+v.camera.x<=800);}
 assert.equal(fitNodes([node('a',-999999,0),node('b',999999,0)],300,440).fits,false);
 assert.throws(()=>fitNodes(nodes,0,440));
});
test('semantic zoom levels and local literal search',()=>{
 assert.equal(detailLevel(.25),'overview');assert.equal(detailLevel(.6),'summary');assert.equal(detailLevel(1),'detail');
 assert.throws(()=>detailLevel(NaN));
 const nodes=[node('Alpha',0,0),node('Beta',0,0)];
 assert.deepEqual(findNodes(nodes,' ALP '),[nodes[0]]);assert.deepEqual(findNodes(nodes,'[.*'),[]);
});
test('bookmark admission is immutable, bounded and rejects invalid names or cameras',()=>{
 const camera={x:24,y:-100,zoom:1.25};
 const a=addBookmark([],'  Home  ',camera);
 assert.equal(a[0].name,'Home');assert.ok(Object.isFrozen(a[0].camera));
 assert.throws(()=>addBookmark(a,'Home',camera));
 assert.throws(()=>addBookmark(a,'Invalid',{...camera,zoom:3}));
 assert.throws(()=>parseBookmarks('[{"name":"X","camera":{"x":0,"y":0,"zoom":1,"extra":1}}]'));
 let b=[];for(let i=0;i<BOOKMARK_LIMIT;i++)b=addBookmark(b,'b'+i,camera);
 assert.throws(()=>addBookmark(b,'overflow',camera));
 assert.deepEqual(parseBookmarks(JSON.stringify(a)),a);
});
