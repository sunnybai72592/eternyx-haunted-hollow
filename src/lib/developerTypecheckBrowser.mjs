// Only bundled compiler declarations, never project-controlled URLs.
import {loadTypecheckLibraries,checkProjectTypes} from "./developerTypecheck.mjs";
const assets=import.meta.glob("/node_modules/typescript/lib/lib.{es5,es2015*,es2016*,es2017*,es2018*,es2019*,es2020*,es2021*,es2022*,dom,dom.iterable,decorators,decorators.legacy}.d.ts",{query:"?raw",import:"default"});
let cached;
export async function checkBrowserProjectTypes(project){
 if(!cached)cached=loadTypecheckLibraries(name=>{
  const load=assets["/node_modules/typescript/lib/"+name];
  if(!load)throw new Error("Bundled compiler library unavailable.");
  return load();
 }).catch(error=>{cached=undefined;throw error;});
 return checkProjectTypes(project,await cached);
}
