import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const component = read("src/components/home/EternalConstellation.tsx");
const css = read("src/components/home/eternal-constellation.css");

test("1: decorative constellation has no pause or resume button", () => {
  assert.doesNotMatch(component, /<button\b|<Pause\b|<Play\b|toggleMotion|aria-pressed/);
  assert.doesNotMatch(css, /eternyx-constellation__motion-toggle/);
});
test("2: obsolete manual pause storage cannot silently freeze the restored orbit", () => {
  assert.doesNotMatch(component, /localStorage|MOTION_STORAGE_KEY|userPaused|toggleMotion/);
  assert.match(component, /data-motion=\{inView && pageVisible \? "running" : "paused"\}/);
});
test("3: continuous motion survives removal of the local control", () => {
  assert.match(css, /animation: eternyx-resonance-orbit 74s linear infinite/);
  assert.match(css, /html\.eternyx-reduced-motion \.eternyx-constellation \*/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\), \(prefers-reduced-data: reduce\), \(forced-colors: active\)/);
});
test("4: descriptive image semantics, rather than fake interactive controls", () => {
  assert.match(component, /role="img"/);
  assert.match(component, /aria-label="ETERNYX connected by design/);
  assert.match(component, /aria-hidden="true"/);
  assert.doesNotMatch(component, /tabIndex=|onClick=/);
});
test("5: mobile layout and forced colors are retained", () => {
  assert.match(css, /@media \(max-width: 639px\)/);
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.match(css, /border-color: CanvasText/);
});
test("6: original ETERNYX identity and all six ecosystem nodes survive", () => {
  assert.match(component, /Connected by design/);
  for (const label of ["SECURITY", "DEVELOP", "AI", "WORKSPACE", "CLOUD", "AUTOMATE"]) {
    assert.ok(component.includes('label: "' + label + '"'));
  }
  assert.match(css, /hsl\(var\(--primary\)/);
  assert.match(css, /hsl\(var\(--accent\)/);
});
