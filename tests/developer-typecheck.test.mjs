import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {dirname,join} from "node:path";
import {loadTypecheckLibraries,checkProjectTypes,exportProjectTypeReport} from "../src/lib/developerTypecheck.mjs";
const lib=dirname(createRequire(import.meta.url).resolve("typescript"));
const libraries=await loadTypecheckLibraries(name=>readFile(join(lib,name),"utf8"));
const project=(source)=>({id:"p",name:"Types",files:[{name:"index.html",content:"<main></main>"},{name:"main.ts",content:source},{name:"helper.ts",content:"export function twice(n:number):number{return n*2;}"},{name:"data.json",content:'{"value":21}'}]});
test("strict compiler checks local cross-file types and real DOM/ES2022 libraries",()=>{
 const clean=checkProjectTypes(project('import {twice} from "./helper.ts"; import data from "./data.json"; const answer:number=twice(data.value); document.body.textContent=String(answer); Promise.resolve(answer);'),libraries);
 assert.deepEqual(clean.issues,[]);
 const bad=checkProjectTypes(project('import {twice} from "./helper.ts"; const value:number=twice("PRIVATE_TEST"); document.body.missingProperty=1;'),libraries);
 assert.ok(bad.issues.some(d=>d.code===2345&&d.file==="main.ts"));
 assert.ok(bad.issues.some(d=>d.code===2339));
 assert.doesNotMatch(exportProjectTypeReport(bad),/PRIVATE_TEST|message/);
});
test("missing and nonlocal imports fail without host filesystem access",()=>{
 const report=checkProjectTypes(project('import x from "uninstalled"; import y from "./missing.ts"; console.log(x,y);'),libraries);
 assert.equal(report.issues.filter(d=>d.code===2307).length,2);
 assert.throws(()=>checkProjectTypes(project("const x:number=1;"),new Map()),/environment incomplete/);
});
