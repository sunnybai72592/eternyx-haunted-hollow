import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname,join} from "node:path";
import {compileLocalPreviewModules} from "../src/lib/developerLocalPreviewModules.mjs";
import {previewDeveloperProject} from "../src/lib/developerProjectLab.mjs";
const require=createRequire(import.meta.url);
const runtime={react:readFileSync(join(dirname(require.resolve("react")),"umd/react.production.min.js"),"utf8"),dom:readFileSync(join(dirname(require.resolve("react-dom")),"umd/react-dom.production.min.js"),"utf8")};
const project=source=>({id:"p",name:"React",files:[{name:"index.html",content:"<main id='root'></main>"},{name:"app.tsx",content:source}]});
test("real bundled React creates elements from compiled TSX",()=>{
 const p=project('import React from "react"; const element=<span id="result">{42}</span>; globalThis.answer=element.props.children; globalThis.version=React.version;');
 const script=compileLocalPreviewModules(p,"app.tsx",runtime),ctx={};
 vm.runInNewContext(script,ctx,{timeout:2000});
 assert.equal(ctx.answer,42);
 assert.match(ctx.version,/^18\./);
 assert.match(previewDeveloperProject(p,"index.html",undefined,script),/connect-src 'none'/);
});
test("React runtime is explicit, arbitrary package imports remain unavailable",()=>{
 assert.throws(()=>compileLocalPreviewModules(project('import React from "react";'),"app.tsx"),/runtime unavailable/);
 assert.throws(()=>compileLocalPreviewModules(project('import x from "random-package";'),"app.tsx",runtime),/Only exact local/);
 const script=compileLocalPreviewModules(project("globalThis.answer=42;"),"app.tsx",runtime);
 assert.ok(script.length<2000);
});
