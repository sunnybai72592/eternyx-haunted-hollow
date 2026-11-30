import ts from "typescript";
import { normalizeDeveloperProject } from "./developerProjectLab.mjs";

// A deliberately bounded CommonJS-style bundle for explicit browser preview.
// No eval, package installation, URL fetching, or external module resolution.
export function compileLocalPreviewModules(project, entryName) {
  const valid=normalizeDeveloperProject(project);
  const files=new Map(valid.files.filter(f=>/\.js$/i.test(f.name)).map(f=>[f.name,f.content]));
  if(!files.has(entryName))throw new Error("Select a local JavaScript entry.");
  const compiled=new Map(),active=new Set();
  function visit(name){
    if(active.has(name))throw new Error("Circular module dependencies are not supported.");
    if(compiled.has(name))return;
    active.add(name);
    const source=files.get(name);
    const ast=ts.createSourceFile(name,source,ts.ScriptTarget.ES2022,true,ts.ScriptKind.JS);
    if(ast.parseDiagnostics.length)throw new Error("JavaScript syntax error in "+name);
    function resolve(spec){
      if(!spec||!ts.isStringLiteral(spec)||!/^\.\/[A-Za-z0-9][A-Za-z0-9_.-]*\.js$/i.test(spec.text)||!files.has(spec.text.slice(2)))throw new Error("Only exact local ./file.js imports are supported in "+name);
      visit(spec.text.slice(2));
    }
    function scan(node){
      if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node)&&node.moduleSpecifier)resolve(node.moduleSpecifier);
      if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword)throw new Error("Dynamic imports are not supported.");
      if(ts.isMetaProperty(node)&&node.keywordToken===ts.SyntaxKind.ImportKeyword)throw new Error("import.meta is not supported.");
      if(ts.isAwaitExpression(node)){
        let p=node.parent;while(p&&!ts.isFunctionLike(p))p=p.parent;
        if(!p)throw new Error("Top-level await is not supported.");
      }
      ts.forEachChild(node,scan);
    }
    scan(ast);
    const result=ts.transpileModule(source,{fileName:name,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,alwaysStrict:true},reportDiagnostics:true});
    if(result.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error))throw new Error("Unable to compile "+name);
    compiled.set(name,result.outputText);
    active.delete(name);
  }
  visit(entryName);
  const definitions=[...compiled].map(([name,source])=>JSON.stringify(name)+":function(require,module,exports){\n"+source+"\n}").join(",\n");
  return '(()=>{"use strict";const modules=Object.assign(Object.create(null),{'+definitions+'});const cache=Object.create(null);function load(name){if(!Object.hasOwn(modules,name))throw new Error("Local module unavailable");if(Object.hasOwn(cache,name))return cache[name].exports;const module={exports:{}};cache[name]=module;modules[name](path=>{if(typeof path!=="string"||!path.startsWith("./"))throw new Error("Only local imports supported");return load(path.slice(2));},module,module.exports);return module.exports;}load('+JSON.stringify(entryName)+');})();';
}
