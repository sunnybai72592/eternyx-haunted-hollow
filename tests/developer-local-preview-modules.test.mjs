import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {compileLocalPreviewModules} from "../src/lib/developerLocalPreviewModules.mjs";
import {previewDeveloperProject} from "../src/lib/developerProjectLab.mjs";
const project=(entry,other="export const value=21;")=>({id:"p",name:"Test",files:[{name:"index.html",content:"<main>test</main>"},{name:"app.js",content:entry},{name:"helper.js",content:other},{name:"unused.js",content:"throw new Error('unused')"}]});
test("real static imports execute locally and unused modules do not run",()=>{
 const p=project('import {value} from "./helper.js"; globalThis.answer=value*2;');
 const script=compileLocalPreviewModules(p,"app.js"),ctx={};
 vm.runInNewContext(script,ctx,{timeout:1000});
 assert.equal(ctx.answer,42);
 assert.doesNotMatch(script,/throw new Error\('unused'\)/);
 assert.match(previewDeveloperProject(p,"index.html",undefined,script),/connect-src 'none'/);
});
test("local module compiler rejects unsupported dependency forms",()=>{
 for(const src of ['import x from "package";','import "./missing.js";','import "./HELPER.js";','import("https://example.com");','await Promise.resolve();','console.log(import.meta.url);'])assert.throws(()=>compileLocalPreviewModules(project(src),"app.js"));
 assert.throws(()=>compileLocalPreviewModules(project('import "./helper.js";','import "./app.js";'),"app.js"),/Circular/);
});
