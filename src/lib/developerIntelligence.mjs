import ts from "typescript";
import {createLocalCompilerEnvironment} from "./developerTypecheck.mjs";
import {MAX_FILE_CHARS} from "./developerProjectLab.mjs";
const LIMIT=40;
const identifier=/^[A-Za-z_$][\w$]*$/;
function spanValid(span,source){
 return span&&Number.isSafeInteger(span.start)&&Number.isSafeInteger(span.length)&&span.start>=0&&span.length>=0&&span.start+span.length<=source.length;
}
export function inspectLocalSymbol(project,libraries,reactLibraries,file,position){
 const {files,all,roots,options,host}=createLocalCompilerEnvironment(project,libraries,reactLibraries);
 const name="/project/"+file,source=files.get(name);
 if(!roots.includes(name)||!/\.(?:js|jsx|ts|tsx)$/i.test(file)||typeof source!=="string"||!Number.isSafeInteger(position)||position<0||position>source.length)throw new Error("Select a valid source position.");
 const service=ts.createLanguageService({...host,
  getCompilationSettings:()=>options,getScriptFileNames:()=>roots,getScriptVersion:()=>"1",
  getScriptSnapshot:path=>all.has(path)?ts.ScriptSnapshot.fromString(all.get(path)):undefined
 });
 try{
  const info=service.getQuickInfoAtPosition(name,position);
  const hover=info?{type:ts.displayPartsToString(info.displayParts).slice(0,600),documentation:ts.displayPartsToString(info.documentation).slice(0,600)}:null;
  const definitions=(service.getDefinitionAtPosition(name,position)||[]).filter(d=>files.has(d.fileName)&&spanValid(d.textSpan,files.get(d.fileName))).slice(0,10).map(d=>({file:d.fileName.slice("/project/".length),index:d.textSpan.start,length:d.textSpan.length}));
  const result=service.getCompletionsAtPosition(name,position,{includeCompletionsForModuleExports:false,includeCompletionsWithInsertText:false,includeCompletionsForImportStatements:false,includeAutomaticOptionalChainCompletions:false});
  const prefix=source.slice(0,position).match(/[A-Za-z_$][\w$]*$/)?.[0]||"";
  const fallback={start:position-prefix.length,length:prefix.length};
  const completions=(result?.entries||[]).filter(e=>identifier.test(e.name)&&!e.source&&!e.hasAction&&!e.insertText).filter(e=>!prefix||e.name.toLowerCase().startsWith(prefix.toLowerCase())).sort((a,b)=>a.sortText.localeCompare(b.sortText)||a.name.localeCompare(b.name)).slice(0,LIMIT).flatMap(e=>{
   const span=e.replacementSpan||result.optionalReplacementSpan||fallback;
   return spanValid(span,source)&&span.start<=position&&span.start+span.length>=position?[{name:e.name,kind:e.kind,start:span.start,length:span.length}]:[];
  });
  return {hover,definitions,completions};
 }finally{service.dispose();}
}
export function applyLocalCompletion(source,entry){
 if(typeof source!=="string"||!entry||!identifier.test(entry.name)||!spanValid({start:entry.start,length:entry.length},source))throw new Error("Invalid completion.");
 const value=source.slice(0,entry.start)+entry.name+source.slice(entry.start+entry.length);
 if(value.length>MAX_FILE_CHARS)throw new Error("Completion exceeds file size limit.");
 return {value,caret:entry.start+entry.name.length};
}
