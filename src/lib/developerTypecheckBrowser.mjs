// Vite resolves these fixed paths at build time. Project files cannot select URLs.
import { loadTypecheckLibraries, loadReactTypeLibraries, checkProjectTypes } from "./developerTypecheck.mjs";
const declarations = import.meta.glob([
  "/node_modules/typescript/lib/lib.{es5,es2015*,es2016*,es2017*,es2018*,es2019*,es2020*,es2021*,es2022*,dom,dom.iterable,decorators,decorators.legacy}.d.ts",
  "/node_modules/@types/{react/index,react/global,react-dom/index,react-dom/client,prop-types/index}.d.ts",
  "/node_modules/csstype/index.d.ts",
], { query: "?url&no-inline", import: "default", eager: true });

async function readDeclaration(path) {
  const url = declarations["/node_modules/" + path];
  if (!url) throw new Error("Bundled compiler declaration unavailable.");
  const response = await fetch(url, { mode: "same-origin", credentials: "same-origin", redirect: "error" });
  if (!response.ok) throw new Error("Could not load compiler declaration.");
  return response.text();
}

let libraries;
function compilerLibraries() {
  libraries ??= Promise.all([
    loadTypecheckLibraries(name => readDeclaration("typescript/lib/" + name)),
    loadReactTypeLibraries(readDeclaration),
  ]).catch(error => { libraries = undefined; throw error; });
  return libraries;
}

export async function checkBrowserProjectTypes(project) {
  return checkProjectTypes(project, ...await compilerLibraries());
}
export async function inspectBrowserSymbol(project, file, position) {
  const { inspectLocalSymbol } = await import("./developerIntelligence.mjs");
  const [libs, react] = await compilerLibraries();
  return inspectLocalSymbol(project, libs, react, file, position);
}
