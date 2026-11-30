import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {dirname,join} from "node:path";
import {loadTypecheckLibraries} from "../src/lib/developerTypecheck.mjs";
import {inspectLocalSymbol,applyLocalCompletion} from "../src/lib/developerIntelligence.mjs";
const lib=dirname(createRequire(import.meta.url).resolve("typescript"));
const libraries=await loadTypecheckLibraries(name=>readFile(join(lib,name),"utf8"));
const project=source=>({id:"p",name:"Symbols",files:[{name:"main.ts",content:source},{name:"helper.ts",content:"export const amount:number=42;"}]});
test("local language service resolves imported symbol types and definitions",()=>{
 const source='import {amount} from "./helper.ts"; const result=amount;';
 const info=inspectLocalSymbol(project(source),libraries,undefined,"main.ts",source.lastIndexOf("amount")+2);
 assert.match(info.hover.type,/number/);
 assert.ok(info.definitions.some(d=>d.file==="helper.ts"));
});
test("member completions apply bounded literal edits without imports",()=>{
 const source="const product={price:42,name:'Eternyx'}; product.pr";
 const info=inspectLocalSymbol(project(source),libraries,undefined,"main.ts",source.length);
 const match=info.completions.find(e=>e.name==="price");
 assert.ok(match);
 assert.equal(applyLocalCompletion(source,match).value,source.slice(0,-2)+"price");
 assert.ok(info.completions.length<=40);
 assert.throws(()=>applyLocalCompletion(source,{name:"bad()",start:0,length:0}));
 assert.throws(()=>inspectLocalSymbol(project(source),libraries,undefined,"main.ts",source.length+1));
});
