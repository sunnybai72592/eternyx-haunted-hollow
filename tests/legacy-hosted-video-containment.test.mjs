import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('legacy hosted video route fails closed for every action without reading requests or contacting providers',async()=>{
 const source=read('supabase/functions/video-generate/index.ts');
 const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 const code=compiled.replace(/import \{ corsHeaders \} from ["']npm:@supabase\/supabase-js@2\/cors["'];?/, '');
 assert.doesNotMatch(code,/\bimport\b|\bfetch\s*\(|\b(?:generateVideo|getVideo|downloadVideo)\s*\(/);
 let handler;
 runInNewContext(code,{Deno:{serve:f=>{handler=f;}},Response,corsHeaders:{'Access-Control-Allow-Origin':'*'},fetch:()=>assert.fail('network forbidden')});
 assert.equal(typeof handler,'function');
 for(const method of ['POST','GET','PUT','DELETE']){
   for(const action of ['create','status','download','unknown']){
     const result=await handler({method,json:()=>assert.fail('body read forbidden'),headers:{get:()=>assert.fail('credentials read forbidden')},action});
     assert.equal(result.status,503);
     assert.equal(result.headers.get('cache-control'),'no-store');
     assert.equal((await result.json()).code,'hosted_video_disabled');
   }
 }
 assert.equal((await handler({method:'OPTIONS'})).status,204);
});
test('hosted UI stays inert while local and scoped job features remain mounted',()=>{
 const ui=read('src/components/HostedVideoGenerator.tsx');
 assert.doesNotMatch(ui,/\bfetch\s*\(|\bsupabase\b|onClick=|action:\s*["'](?:create|status|download)/);
 const page=read('src/pages/AIVideoStudio.tsx');
 for(const tag of ['CpuDurationPlan','LocalVideoEditor','VideoStoryboard','PrivateVideoDownload']) assert.ok(page.includes('<'+tag),tag);
 assert.doesNotMatch(page,/<HostedVideoGenerator\b/);
 assert.match(page,/Generation is intentionally unavailable/);
 assert.doesNotMatch(page,/Generation live|Text & image to video live/);
});
