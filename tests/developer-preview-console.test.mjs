import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {previewConsoleBootstrap,acceptPreviewConsoleEvent} from "../src/lib/developerPreviewConsole.mjs";
import {createDeveloperProject,previewDeveloperProject} from "../src/lib/developerProjectLab.mjs";
const session="12345678-1234-1234-1234-123456789abc";
test("bridge captures real console calls and bounds output without expanding objects",()=>{
 const messages=[],handlers={},noop=()=>{};
 const ctx={parent:{postMessage:(data,target)=>messages.push({data,target})},console:{log:noop,info:noop,warn:noop,error:noop,debug:noop},addEventListener:(kind,fn)=>handlers[kind]=fn};
 vm.runInNewContext(previewConsoleBootstrap(session),ctx);
 ctx.console.log("hello",42,{secret:"hidden"});
 handlers.error({message:"boom"});
 for(let i=0;i<120;i++)ctx.console.warn("x".repeat(800));
 assert.equal(messages.length,100);
 assert.equal(messages[0].data.text,"hello 42 [object]");
 assert.equal(messages[1].data.level,"runtime-error");
 assert.equal(messages[2].data.text.length,500);
 assert.equal(messages[0].target,"*");
});
test("host rejects wrong source, origin, session, level and oversized payload",()=>{
 const frame={},data={type:"eternyx-preview-console-v1",session,level:"log",text:"hello"};
 const event={source:frame,origin:"null",data};
 assert.deepEqual(acceptPreviewConsoleEvent(event,frame,session),{level:"log",text:"hello"});
 for(const bad of [{...event,source:{}},{...event,origin:"https://example.org"},{...event,data:{...data,session:"old"}},{...event,data:{...data,level:"other"}},{...event,data:{...data,text:"x".repeat(501)}}])assert.equal(acceptPreviewConsoleEvent(bad,frame,session),null);
});
test("instrumentation precedes user HTML, only on explicit console preview, preserves CSP",()=>{
 const project=createDeveloperProject();
 const html=previewDeveloperProject(project,"index.html",session);
 assert.ok(html.indexOf("eternyx-preview-console-v1")<html.indexOf("<body>"));
 assert.match(html,/connect-src 'none'/);
 assert.doesNotMatch(previewDeveloperProject(project),/eternyx-preview-console-v1/);
 assert.throws(()=>previewConsoleBootstrap("</script>"),/Invalid/);
});
