import {MAX_FILE_CHARS} from "./developerProjectLab.mjs";
export const identifier=/^[A-Za-z_$][\w$]*$/;
export function spanValid(span,source){
 return span&&Number.isSafeInteger(span.start)&&Number.isSafeInteger(span.length)&&span.start>=0&&span.length>=0&&span.start+span.length<=source.length;
}
export function applyLocalCompletion(source,entry){
 if(typeof source!=="string"||!entry||!identifier.test(entry.name)||!spanValid({start:entry.start,length:entry.length},source))throw new Error("Invalid completion.");
 const value=source.slice(0,entry.start)+entry.name+source.slice(entry.start+entry.length);
 if(value.length>MAX_FILE_CHARS)throw new Error("Completion exceeds file size limit.");
 return {value,caret:entry.start+entry.name.length};
}
