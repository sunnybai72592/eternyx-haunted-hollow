import { runtimeAssertionBootstrap } from "./developerRuntimeAssertions.mjs";
// Preview diagnostics are untrusted, ephemeral and never authorization evidence.
export const PREVIEW_LOG_LIMIT=100;
export const PREVIEW_LOG_CHARS=500;
const levels=["log","info","warn","error","debug","runtime-error","unhandled-rejection"];
const validSession=s=>typeof s==="string"&&/^[a-f0-9-]{36}$/i.test(s);
export function previewConsoleBootstrap(session) {
  if(!validSession(session))throw new Error("Invalid preview session.");
  return `(()=>{"use strict";
    const session=${JSON.stringify(session)};
    const send=parent.postMessage.bind(parent);
    let count=0;
    const format=v=>{if(v===null)return "null";switch(typeof v){case "string":return v.slice(0,500);case "number":case "boolean":case "undefined":case "bigint":return String(v).slice(0,500);default:return "["+typeof v+"]";}};
    const emit=(level,args,location)=>{if(count>=100)return;count++;try{send({type:"eternyx-preview-console-v1",session,level,text:args.slice(0,5).map(format).join(" ").slice(0,500),location},"*");}catch{}};
    for(const level of ["log","info","warn","error","debug"]){const original=console[level].bind(console);console[level]=(...args)=>{emit(level,args);original(...args);};}
    addEventListener("error",event=>emit("runtime-error",[event.message||"Script error"],event.filename==="about:srcdoc"?{line:event.lineno,column:event.colno}:undefined));
    addEventListener("unhandledrejection",event=>emit("unhandled-rejection",[event.reason instanceof Error?event.reason.message:event.reason]));
    ${runtimeAssertionBootstrap()}
  })();`;
}
export function acceptPreviewConsoleEvent(event,frameWindow,session) {
  if(!frameWindow||!validSession(session)||event.source!==frameWindow||event.origin!=="null")return null;
  const data=event.data;
  if(!data||typeof data!=="object"||data.type!=="eternyx-preview-console-v1"||data.session!==session||!levels.includes(data.level)||typeof data.text!=="string"||data.text.length>PREVIEW_LOG_CHARS)return null;
  const row={level:data.level,text:data.text};
  const loc=data.location;
  if(data.level==="runtime-error"&&loc&&Number.isSafeInteger(loc.line)&&loc.line>0&&loc.line<=200000&&Number.isSafeInteger(loc.column)&&loc.column>0&&loc.column<=200000)return {...row,location:{line:loc.line,column:loc.column}};
  return row;
}
