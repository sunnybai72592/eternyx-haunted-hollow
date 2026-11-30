import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {compileLocalPreviewBundle} from "../src/lib/developerLocalPreviewModules.mjs";
import {previewDeveloperProject} from "../src/lib/developerProjectLab.mjs";
import {previewModuleLocation,previewScriptBaseLine,originalLineTable} from "../src/lib/developerPreviewLocations.mjs";
import {acceptPreviewConsoleEvent} from "../src/lib/developerPreviewConsole.mjs";
test("compiled helper error maps to original project line",()=>{
 const p={id:"p",name:"Runtime",files:[{name:"index.html",content:"<main>\nTest\n</main>"},{name:"app.js",content:'import {fail} from "./helper.js";\nfail();'},{name:"helper.js",content:'export function fail(){\n  throw new Error("test");\n}'}]};
 const bundle=compileLocalPreviewBundle(p,"app.js");
 const generated=bundle.script.split("\n").findIndex(line=>line.includes('throw new Error("test")'));
 assert.ok(generated>0);
 const base=previewScriptBaseLine(previewDeveloperProject(p,"index.html",undefined,""));
 assert.deepEqual(previewModuleLocation(base+generated,base,bundle.locations),{file:"helper.js",line:2});
 assert.throws(()=>vm.runInNewContext(bundle.script,{}),/test/);
 assert.doesNotMatch(bundle.script,/sourceMappingURL/);
 assert.equal(previewModuleLocation(base,base,bundle.locations),null);
});
test("line mapping is conservative and invalid locations are discarded",()=>{
 assert.deepEqual(originalLineTable(JSON.stringify({mappings:"AAAA;AACA;"})),[1,2,null]);
 assert.deepEqual(originalLineTable(JSON.stringify({mappings:"AAAA,AACA"})),[null]);
 const session="12345678-1234-1234-1234-123456789abc",frame={};
 const data={type:"eternyx-preview-console-v1",session,level:"runtime-error",text:"test",location:{line:8,column:2}};
 const event={source:frame,origin:"null",data};
 assert.deepEqual(acceptPreviewConsoleEvent(event,frame,session).location,{line:8,column:2});
 assert.equal(acceptPreviewConsoleEvent({...event,data:{...data,location:{line:-1,column:1}}},frame,session).location,undefined);
 assert.equal(acceptPreviewConsoleEvent({...event,data:{...data,level:"log"}},frame,session).location,undefined);
});
