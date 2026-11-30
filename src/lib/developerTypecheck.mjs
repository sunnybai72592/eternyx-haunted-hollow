import ts from "typescript";
import {normalizeDeveloperProject} from "./developerProjectLab.mjs";
export const TYPECHECK_LIMIT=80;
// Exact installed React 18 declaration set. Project code never chooses asset URLs.
export const REACT_TYPE_FILES=Object.freeze({
 "/vendor/react/index.d.ts":"@types/react/index.d.ts",
 "/vendor/react/global.d.ts":"@types/react/global.d.ts",
 "/vendor/react-dom/index.d.ts":"@types/react-dom/index.d.ts",
 "/vendor/react-dom/client.d.ts":"@types/react-dom/client.d.ts",
 "/vendor/prop-types/index.d.ts":"@types/prop-types/index.d.ts",
 "/vendor/csstype/index.d.ts":"csstype/index.d.ts"
});
export async function loadReactTypeLibraries(read){
 const result=new Map();
 for(const [key,path] of Object.entries(REACT_TYPE_FILES)){
  const source=await read(path);
  if(typeof source!=="string"||!source.length||source.length>3000000)throw new Error("React compiler declarations unavailable.");
  result.set(key,source);
 }
 return result;
}
const LIB=/^lib\.(?:es(?:5|201[5-9]|202[0-2])(?:\.[a-z0-9]+)*|dom(?:\.iterable)?|decorators(?:\.legacy)?)\.d\.ts$/;
export async function loadTypecheckLibraries(read){
 const libs=new Map(),queue=["lib.es2022.d.ts","lib.dom.d.ts","lib.dom.iterable.d.ts"];
 while(queue.length){
  const name=queue.shift();
  if(libs.has(name))continue;
  if(!LIB.test(name)||libs.size>=80)throw new Error("Unsupported compiler library reference.");
  const source=await read(name);
  if(typeof source!=="string"||!source.length||source.length>3000000)throw new Error("Compiler library unavailable.");
  libs.set(name,source);
  for(const match of source.matchAll(/<reference\s+lib="([a-z0-9.]+)"\s*\/>/g))queue.push("lib."+match[1]+".d.ts");
 }
 return libs;
}
export function createLocalCompilerEnvironment(project,libraries,reactLibraries=undefined){
 const valid=normalizeDeveloperProject(project);
 const files=new Map(valid.files.filter(f=>/\.(?:ts|tsx|js|jsx|json)$/i.test(f.name)).map(f=>["/project/"+f.name,f.content]));
 const roots=[...files.keys()].filter(name=>/\.(?:ts|tsx|js|jsx)$/i.test(name));
 const typed=roots.filter(name=>/\.tsx?$/i.test(name));

 const all=new Map(files);
 const useReact=reactLibraries!==undefined;
 if(useReact){
  for(const key of Object.keys(REACT_TYPE_FILES)){
   const source=reactLibraries.get(key);
   if(typeof source!=="string"||!source.length||source.length>3000000)throw new Error("React compiler declarations incomplete.");
   all.set(key,source);
  }
  roots.push("/vendor/react/index.d.ts");
 }else if(typed.some(name=>/\.tsx$/i.test(name)))throw new Error("React compiler declarations incomplete.");
 for(const [name,source] of libraries){if(!LIB.test(name)||typeof source!=="string")throw new Error("Invalid compiler library.");all.set("/lib/"+name,source);}
 const options={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,strict:true,jsx:ts.JsxEmit.React,noEmit:true,allowJs:true,checkJs:false,resolveJsonModule:true,allowImportingTsExtensions:true,esModuleInterop:true,skipLibCheck:true,types:[],lib:["lib.es2022.d.ts","lib.dom.d.ts","lib.dom.iterable.d.ts"]};
 const host={
  getSourceFile:(name,languageVersion)=>all.has(name)?ts.createSourceFile(name,all.get(name),languageVersion,true):undefined,
  getDefaultLibFileName:()=>"/lib/lib.es2022.d.ts",getDefaultLibLocation:()=>"/lib",
  writeFile:()=>{throw new Error("Type checking cannot emit files.");},
  getCurrentDirectory:()=>"/project",getCanonicalFileName:name=>name,useCaseSensitiveFileNames:()=>true,getNewLine:()=>"\n",
  fileExists:name=>all.has(name),readFile:name=>all.get(name),directoryExists:name=>["/","/lib","/project","/vendor","/vendor/react","/vendor/react-dom","/vendor/prop-types","/vendor/csstype"].includes(name),getDirectories:()=>[],
  resolveModuleNames:(names,containingFile)=>names.map(spec=>{
   const vendor=useReact&&({react:"/vendor/react/index.d.ts","react-dom/client":"/vendor/react-dom/client.d.ts",...(containingFile.startsWith("/vendor/")?{"react-dom":"/vendor/react-dom/index.d.ts","prop-types":"/vendor/prop-types/index.d.ts",csstype:"/vendor/csstype/index.d.ts"}:{})})[spec];
   if(typeof vendor==="string"&&all.has(vendor))return {resolvedFileName:vendor,extension:ts.Extension.Dts,isExternalLibraryImport:true};
   if(!containingFile.startsWith("/project/"))return undefined;
   if(!/^\.\/[A-Za-z0-9][A-Za-z0-9_.-]*\.(?:js|ts|jsx|tsx|json)$/i.test(spec))return undefined;
   const name="/project/"+spec.slice(2);
   if(!files.has(name))return undefined;
   return {resolvedFileName:name,extension:/\.d\.ts$/i.test(name)?ts.Extension.Dts:/\.tsx$/i.test(name)?ts.Extension.Tsx:/\.jsx$/i.test(name)?ts.Extension.Jsx:/\.ts$/i.test(name)?ts.Extension.Ts:/\.json$/i.test(name)?ts.Extension.Json:ts.Extension.Js,isExternalLibraryImport:false};
  })
 };
 return {files,all,roots,typed,options,host};
}
export function checkProjectTypes(project,libraries,reactLibraries=undefined){
 const {files,roots,typed,options,host}=createLocalCompilerEnvironment(project,libraries,reactLibraries);
 if(!typed.length)return {filesChecked:0,issues:[],truncated:false};
 const program=ts.createProgram(roots,options,host);
 const global=[...program.getOptionsDiagnostics(),...program.getGlobalDiagnostics()];
 if(global.some(d=>d.category===ts.DiagnosticCategory.Error))throw new Error("Compiler environment incomplete; no type-check result.");
 const diagnostics=ts.getPreEmitDiagnostics(program).filter(d=>d.category===ts.DiagnosticCategory.Error&&d.file&&files.has(d.file.fileName));
 const issues=diagnostics.slice(0,TYPECHECK_LIMIT).map(d=>{
  const {line,character}=d.file.getLineAndCharacterOfPosition(d.start??0);
  return {file:d.file.fileName.slice("/project/".length),line:line+1,column:character+1,code:d.code,message:ts.flattenDiagnosticMessageText(d.messageText,"\n").slice(0,500)};
 });
 return {filesChecked:typed.length,issues,truncated:diagnostics.length>TYPECHECK_LIMIT};
}
export function exportProjectTypeReport(report){
 return JSON.stringify({schema:"eternyx-local-typecheck-v1",scope:"Strict local TypeScript semantic diagnostics; not execution or security evidence",filesChecked:report.filesChecked,truncated:report.truncated,issues:report.issues.map(({file,line,column,code})=>({file,line,column,code})),productionVerified:false},null,2);
}
