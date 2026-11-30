import { originalLineTable } from "./developerPreviewLocations.mjs";
import ts from "typescript";
import { normalizeDeveloperProject } from "./developerProjectLab.mjs";

// A deliberately bounded CommonJS-style bundle for explicit browser preview.
// No eval, package installation, URL fetching, or external module resolution.
export function compileLocalPreviewModules(project, entryName, reactRuntime=undefined) {
  return compileLocalPreviewBundle(project,entryName,reactRuntime).script;
}
export function compileLocalPreviewBundle(project, entryName, reactRuntime=undefined) {
  const valid=normalizeDeveloperProject(project);
  const files=new Map(valid.files.filter(f=>/\.(?:js|ts|jsx|tsx|json)$/i.test(f.name)).map(f=>[f.name,f.content]));
  if(typeof entryName!=="string"||!/\.(?:js|ts|jsx|tsx)$/i.test(entryName)||/\.d\.ts$/i.test(entryName)||!files.has(entryName))throw new Error("Select a local JavaScript entry or TypeScript implementation file.");
  const compiled=new Map(),active=new Set(),maps=new Map();
  function addReact(name){
    if(compiled.has(name))return;
    if(!reactRuntime||typeof reactRuntime.react!=="string"||typeof reactRuntime.dom!=="string"||reactRuntime.react.length>100000||reactRuntime.dom.length>500000)throw new Error("Bundled React runtime unavailable.");
    if(name==="react-dom/client")addReact("react");
    compiled.set(name,name==="react"?reactRuntime.react:reactRuntime.dom);
  }
  function visit(name){
    if(active.has(name))throw new Error("Circular module dependencies are not supported.");
    if(compiled.has(name))return;
    active.add(name);
    const source=files.get(name);
    if(/\.json$/i.test(name)){
      try{JSON.parse(source);}catch{throw new Error("Invalid JSON in "+name);}
      // Parse the original text in the sandbox, not an object literal: preserves
      // own "__proto__" keys and exact JSON semantics. Escape every '<' so the
      // embedded data cannot terminate an HTML script or change its tokenization.
      const literal=JSON.stringify(source).replace(/</g,"\\u003c");
      compiled.set(name,'Object.defineProperty(exports,"__esModule",{value:true});exports.default=JSON.parse('+literal+');');
      active.delete(name);
      return;
    }
    const typed=/\.tsx?$/i.test(name);
    const ast=ts.createSourceFile(name,source,ts.ScriptTarget.ES2022,true,/\.tsx$/i.test(name)?ts.ScriptKind.TSX:/\.jsx$/i.test(name)?ts.ScriptKind.JSX:typed?ts.ScriptKind.TS:ts.ScriptKind.JS);
    if(ast.parseDiagnostics.length)throw new Error((typed?"TypeScript":"JavaScript")+" syntax error in "+name);
    function resolve(spec,node){
      if(spec&&ts.isStringLiteral(spec)&&["react","react-dom/client"].includes(spec.text)){
        if(!ts.isImportDeclaration(node)||node.attributes)throw new Error("Use explicit imports from the bundled React runtime.");
        addReact(spec.text);return;
      }
      if(!spec||!ts.isStringLiteral(spec)||!/^\.\/[A-Za-z0-9][A-Za-z0-9_.-]*\.(?:js|ts|jsx|tsx|json)$/i.test(spec.text)||/\.d\.ts$/i.test(spec.text)||!files.has(spec.text.slice(2)))throw new Error("Only exact local ./file.js imports are supported in "+name);
      if(/\.json$/i.test(spec.text)){
        if(!ts.isImportDeclaration(node)||!node.importClause?.name||node.importClause.namedBindings||node.importClause.isTypeOnly||node.attributes)
          throw new Error("JSON supports a default import only, without import attributes, in "+name);
      }
      visit(spec.text.slice(2));
    }
    function scan(node){
      if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node)&&node.moduleSpecifier)resolve(node.moduleSpecifier,node);
      if(ts.isImportEqualsDeclaration(node)||ts.isExportAssignment(node)&&node.isExportEquals)throw new Error("TypeScript import = and export = are not supported.");
      if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword)throw new Error("Dynamic imports are not supported.");
      if(ts.isMetaProperty(node)&&node.keywordToken===ts.SyntaxKind.ImportKeyword)throw new Error("import.meta is not supported.");
      if(ts.isAwaitExpression(node)){
        let p=node.parent;while(p&&!ts.isFunctionLike(p))p=p.parent;
        if(!p)throw new Error("Top-level await is not supported.");
      }
      ts.forEachChild(node,scan);
    }
    scan(ast);
    const result=ts.transpileModule(source,{fileName:name,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,alwaysStrict:true,sourceMap:true,jsx:ts.JsxEmit.React,esModuleInterop:true},reportDiagnostics:true});
    if(result.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error))throw new Error("Unable to compile "+name);
    compiled.set(name,result.outputText.replace(/\/\/# sourceMappingURL=[^\r\n]*\s*$/,""));
    maps.set(name,originalLineTable(result.sourceMapText));
    active.delete(name);
  }
  visit(entryName);
  let script='\n(()=>{"use strict";const modules=Object.assign(Object.create(null),{\n';
  const locations=Object.create(null);
  for(const [name,source] of compiled){
    script+=JSON.stringify(name)+":function(require,module,exports){\n";
    const start=script.split("\n").length-1;
    const map=maps.get(name)||[];
    for(let i=0;i<map.length;i++)if(map[i]!==null)locations[start+i]={file:name,line:map[i]};
    script+=source+"\n},\n";
  }
  script+='});const cache=Object.create(null);function load(name){if(!Object.hasOwn(modules,name))throw new Error("Local module unavailable");if(Object.hasOwn(cache,name))return cache[name].exports;const module={exports:{}};cache[name]=module;modules[name](path=>{if(path==="react"||path==="react-dom/client")return load(path);if(typeof path!=="string"||!path.startsWith("./"))throw new Error("Only local imports supported");return load(path.slice(2));},module,module.exports);return module.exports;}load('+JSON.stringify(entryName)+');})();';
  return {script,locations};
}
