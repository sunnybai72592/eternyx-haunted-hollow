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

test("JSON default imports execute as data, preserve prototype keys and cannot end script tags",()=>{
 const p=project('import config from "./config.json"; globalThis.answer=config.answer; globalThis.own=Object.hasOwn(config,"__proto__"); globalThis.text=config.text;');
 const raw='{"answer":42,"__proto__":{"polluted":true},"text":"</script><script>bad()</script>"}';
 p.files.push({name:"config.json",content:raw});
 const script=compileLocalPreviewModules(p,"app.js"),ctx={};
 vm.runInNewContext(script,ctx,{timeout:1000});
 assert.equal(ctx.answer,42);
 assert.equal(ctx.own,true);
 assert.equal(ctx.text,JSON.parse(raw).text);
 assert.doesNotMatch(script,/<\/script/i);
 assert.match(previewDeveloperProject(p,"index.html",undefined,script),/connect-src 'none'/);
});
test("JSON validation is fail-closed and only supports explicit default imports",()=>{
 const p=project('import data from "./config.json"; globalThis.answer=data;');
 p.files.push({name:"config.json",content:"{broken"});
 assert.throws(()=>compileLocalPreviewModules(p,"app.js"),/Invalid JSON in config.json/);
 p.files.at(-1).content="42";
 const ctx={};vm.runInNewContext(compileLocalPreviewModules(p,"app.js"),ctx);
 assert.equal(ctx.answer,42);
 assert.throws(()=>compileLocalPreviewModules(p,"config.json"),/JavaScript entry/);
 for(const src of ['import {value} from "./config.json";','import * as config from "./config.json";','export * from "./config.json";','import "./config.json";','import data from "./CONFIG.json";']){
   p.files[1].content=src;
   assert.throws(()=>compileLocalPreviewModules(p,"app.js"));
 }
});

test("mixed TypeScript, JavaScript and JSON module graph executes without type syntax",()=>{
 const p=project('export const offset=2;');
 p.files.push({name:"main.ts",content:'import {offset} from "./app.js";\nimport {double} from "./math.ts";\nimport config from "./config.json";\ninterface Config {value:number}\nconst data: Config=config;\nglobalThis.answer=double(data.value)+offset;'},{name:"math.ts",content:'export function double(n: number): number {return n*2;}'},{name:"config.json",content:'{"value":20}'});
 const ctx={};vm.runInNewContext(compileLocalPreviewModules(p,"main.ts"),ctx,{timeout:1000});
 assert.equal(ctx.answer,42);
 assert.doesNotMatch(previewDeveloperProject(p),/interface Config/);
 assert.match(previewDeveloperProject(p,"index.html",undefined,compileLocalPreviewModules(p,"main.ts")),/connect-src 'none'/);
});
test("TypeScript syntax failure and unsupported declaration entries fail before execution",()=>{
 const p=project("globalThis.ok=true;");
 p.files.push({name:"broken.ts",content:"const value: = 1;"},{name:"types.d.ts",content:"declare const x:number;"});
 assert.throws(()=>compileLocalPreviewModules(p,"broken.ts"),/syntax error|compile/i);
 assert.throws(()=>compileLocalPreviewModules(p,"types.d.ts"),/entry/);
 p.files.at(-2).content='import "./types.d.ts";';
 assert.throws(()=>compileLocalPreviewModules(p,"broken.ts"));
 p.files.at(-2).content='import fs = require("fs");';
 assert.throws(()=>compileLocalPreviewModules(p,"broken.ts"),/import =/);
});
