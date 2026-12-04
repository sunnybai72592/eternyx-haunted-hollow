import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { themeAccountKey, readSurfaceTheme, writeSurfaceTheme } from "../src/lib/accountThemePreference.mjs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const storage = () => {
  const map = new Map();
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
};

test("surface themes persist per verified account, not per profile row", () => {
  const s = storage();
  const a = themeAccountKey(true, "a", "a"), b = themeAccountKey(true, "b", "b");
  assert.notEqual(a, b);
  assert.equal(readSurfaceTheme(s, a, "dark"), "dark");
  for (const theme of ["cyberpunk", "dark", "matrix"]) {
    assert.equal(writeSurfaceTheme(s, a, theme), true);
    assert.equal(readSurfaceTheme(s, a, "cyberpunk"), theme);
  }
  assert.equal(readSurfaceTheme(s, b, undefined), "cyberpunk");
  assert.equal(writeSurfaceTheme(s, b, "dark"), true);
  assert.equal(readSurfaceTheme(s, a, undefined), "matrix");
  assert.equal(readSurfaceTheme(s, b, undefined), "dark");
});
test("unverified principals cannot access or save another account theme", () => {
  for (const args of [[false,"a","a"],[true,"a","b"],[true,"a",null],[true,null,null]]) {
    const key = themeAccountKey(...args);
    assert.equal(key, null);
    assert.equal(readSurfaceTheme(storage(), key, "matrix", {key:null,theme:"dark"}), "cyberpunk");
    assert.equal(writeSurfaceTheme(storage(), key, "dark"), false);
  }
});
test("blocked storage supports temporary choice without false persistence, invalid themes fail closed", () => {
  const denied = {getItem(){throw Error("denied")},setItem(){throw Error("denied")}};
  const key = themeAccountKey(true,"a","a");
  assert.equal(writeSurfaceTheme(denied,key,"dark"),false);
  assert.equal(readSurfaceTheme(denied,key,"cyberpunk",{key,theme:"dark"}),"dark");
  assert.equal(readSurfaceTheme(denied,themeAccountKey(true,"b","b"),"cyberpunk",{key,theme:"dark"}),"cyberpunk");
  assert.equal(writeSurfaceTheme(storage(),key,"unsupported"),false);
  assert.equal(readSurfaceTheme({getItem:()=>"unsupported"},key,"unsupported"),"cyberpunk");
});
test("surface theme tokens and preview share an independent neutral hue; command ring is scoped", () => {
  const css = read("src/styles/eternyx-palettes.css");
  for (const mode of ["cyberpunk","dark","matrix"]) {
    assert.ok(css.includes("data-eter-theme='" + mode + "'"));
    assert.ok(css.includes("data-surface-preview='" + mode + "'"));
  }
  assert.match(read("tailwind.config.ts"), /--eternyx-surface-hue/);
  assert.match(read("src/lib/accountTheme.ts"), /profile\?\.user_id === user\?\.id/);
  const index = read("src/index.css");
  assert.match(index, /\.eternyx-command-search \[cmdk-input-wrapper\]:focus-within/);
  assert.match(index, /box-shadow: inset 0 0 0 1px hsl\(var\(--ring\)\)/);
  assert.match(index, /\[cmdk-input\] \{[^}]*outline: none !important/);
  assert.match(index, /outline: 2px solid Highlight/);
});
