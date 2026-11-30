// Only bundled compiler declarations, never project-controlled URLs.
import {loadTypecheckLibraries,loadReactTypeLibraries,checkProjectTypes} from "./developerTypecheck.mjs";
const assets=import.meta.glob("/node_modules/typescript/lib/lib.{es5,es2015*,es2016*,es2017*,es2018*,es2019*,es2020*,es2021*,es2022*,dom,dom.iterable,decorators,decorators.legacy}.d.ts",{query:"?raw",import:"default"});
let cached;
async function compilerLibraries(){
 if(!cached)cached=loadTypecheckLibraries(name=>{
  const load=assets["/node_modules/typescript/lib/"+name];
  if(!load)throw new Error("Bundled compiler library unavailable.");
  return load();
 }).catch(error=>{cached=undefined;throw error;});
 if(!cachedReact)cachedReact=loadReactTypeLibraries(path=>reactSources.get(path)).catch(error=>{cachedReact=undefined;throw error;});
 return [await cached,await cachedReact];
}

export async function checkBrowserProjectTypes(project){return checkProjectTypes(project,...await compilerLibraries());}
export async function inspectBrowserSymbol(project,file,position){const {inspectLocalSymbol}=await import("./developerIntelligence.mjs");const [libs,react]=await compilerLibraries();return inspectLocalSymbol(project,libs,react,file,position);}

// Loaded only by an explicit compiler action, from the existing lockfile.
import reactIndex from "../../node_modules/@types/react/index.d.ts?raw";
import reactGlobal from "../../node_modules/@types/react/global.d.ts?raw";
import domIndex from "../../node_modules/@types/react-dom/index.d.ts?raw";
import domClient from "../../node_modules/@types/react-dom/client.d.ts?raw";
import propTypes from "../../node_modules/@types/prop-types/index.d.ts?raw";
import cssTypes from "../../node_modules/csstype/index.d.ts?raw";
const reactSources=new Map([["@types/react/index.d.ts",reactIndex],["@types/react/global.d.ts",reactGlobal],["@types/react-dom/index.d.ts",domIndex],["@types/react-dom/client.d.ts",domClient],["@types/prop-types/index.d.ts",propTypes],["csstype/index.d.ts",cssTypes]]);
let cachedReact;
