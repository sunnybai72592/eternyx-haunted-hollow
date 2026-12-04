import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const css = read("src/styles/lamp-auth.css");
const atmosphere = read("src/components/auth/AuthAtmosphere.tsx");

test("auth retains the lamp and a single application main landmark", () => {
  assert.doesNotMatch(atmosphere, /<main\b/);
  assert.match(atmosphere, /<AuthLamp on=\{on\} onToggle=\{toggleLamp\}/);
  assert.match(atmosphere, /role="status"/);
  assert.doesNotMatch(atmosphere, /EternyxPaletteDock/);
});
test("auth controls keep minimum touch sizes and a readable focused form", () => {
  assert.match(css, /\.auth-sound-toggle \{ min-width: 44px; min-height: 44px;/);
  assert.match(css, /\.auth-form-shell input \{ min-height: 48px; font-size: 1rem;/);
  assert.match(css, /\.auth-form-shell button \{ min-height: 44px;/);
  assert.match(css, /data-light='off'\] \.lamp-auth-form:focus-within \{\s*opacity: 1;\s*filter: none;/);
  assert.match(css, /html\.high-contrast \.lamp-auth-page\[data-light\] \.lamp-auth-form \{ opacity: 1; filter: none;/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.match(css, /grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
});
