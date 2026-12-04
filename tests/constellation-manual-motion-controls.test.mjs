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
test("2: static illustration requires no stored motion preference or listeners", () => {
  assert.doesNotMatch(component, /localStorage|useState|useEffect|useRef|IntersectionObserver|addEventListener/);
  assert.doesNotMatch(component, /data-motion=/);
});
test("3: no repeating motion remains after removing the control", () => {
  assert.doesNotMatch(css, /@keyframes|\banimation(?:-[\w-]+)?:|\btransition(?:-[\w-]+)?:|will-change:/);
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
