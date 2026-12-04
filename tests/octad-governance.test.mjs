import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const compile = name => ts.transpileModule(readFileSync(new URL('../src/core/octad/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const url = s => 'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const {createOctadAuthority,OCTAD_GOVERNANCE_LIMITS}=await import(url(compile('governance').replace(/from ['"]\.\/artifacts['"]/, 'from '+JSON.stringify(url(compile('artifacts'))))));
const req={scope:'realm-a',subject:'worker-a',engine:'nexus',artifactId:'snapshot-1',action:'read'};
const spec={subject:req.subject,engine:req.engine,artifactId:req.artifactId,actions:['read'],ttlMs:100};
const setup=()=>createOctadAuthority('realm-a','owner-a',()=>0);
test('default denial, exact resource/action and principal matching',()=>{
 const a=setup(),v=a.verifier,c=a.issue(spec);
 assert.equal(v.allows(c,req),true);
 for(const changed of [{scope:'realm-b'},{subject:'worker-b'},{engine:'cosmos'},{artifactId:'snapshot-2'},{action:'write'},{action:'delete'}])
   assert.equal(v.allows(c,{...req,...changed}),false);
 for(const forged of [null,{},JSON.parse(JSON.stringify(c)),String('capability')]) assert.equal(v.allows(forged,req),false);
 assert.equal(v.allows(c,null),false);
 assert.equal(v.issue,undefined);
 assert.equal(v.revoke,undefined);
 assert.equal(setup().verifier.allows(c,req),false);
});
test('capability permissions are copied; owner has no implicit bypass',()=>{
 const a=setup(),actions=['read'],c=a.issue({...spec,actions});
 actions.push('delete');
 assert.equal(a.verifier.allows(c,{...req,action:'delete'}),false);
 assert.equal(a.verifier.allows(c,{...req,subject:'owner-a'}),false);
 assert.equal(Object.isFrozen(c),true);
 assert.equal(Object.isFrozen(a.identity),true);
});
test('expiry boundary, explicit revocation and controller close',()=>{
 let time=0;const a=createOctadAuthority('realm-a','owner-a',()=>time);
 const c=a.issue(spec),d=a.issue(spec);
 time=99;assert.equal(a.verifier.allows(c,req),true);
 time=100;assert.equal(a.verifier.allows(c,req),false);
 assert.equal(a.verifier.allows(d,req),false);
 const e=a.issue(spec);assert.equal(a.revoke(e),true);assert.equal(a.verifier.allows(e,req),false);
 const f=a.issue(spec);a.revokeAll();assert.equal(a.verifier.allows(f,req),false);
 const g=a.issue(spec);a.close();assert.equal(a.verifier.allows(g,req),false);assert.throws(()=>a.issue(spec),/closed/);
});
test('malformed grant requests and bounded grant capacity',()=>{
 const a=setup();
 for(const bad of [{subject:123},{subject:''},{engine:'other'},{artifactId:'*'},{actions:[]},{actions:['read','read']},{actions:['admin']},{actions:new Array(1)},{ttlMs:0},{ttlMs:NaN},{ttlMs:Infinity},{ttlMs:1.5},{ttlMs:OCTAD_GOVERNANCE_LIMITS.maxTtlMs+1}])
   assert.throws(()=>a.issue({...spec,...bad}),/Invalid grant/);
 assert.throws(()=>createOctadAuthority(123,'owner-a'),/identity/);
 const caps=Array.from({length:OCTAD_GOVERNANCE_LIMITS.activeGrants},()=>a.issue(spec));
 assert.throws(()=>a.issue(spec),/capacity/);
 assert.equal(a.revoke(caps[0]),true);assert.ok(a.issue(spec));
});
test('expired capacity is reclaimed and clock rollback fails closed',()=>{
 let time=100;const a=createOctadAuthority('realm-a','owner-a',()=>time);
 for(let i=0;i<OCTAD_GOVERNANCE_LIMITS.activeGrants;i++) a.issue({...spec,ttlMs:1});
 time=101;const c=a.issue(spec);assert.equal(a.verifier.allows(c,req),true);
 time=100;assert.equal(a.verifier.allows(c,req),false);
 time=102;assert.throws(()=>a.issue(spec),/closed/);
});
