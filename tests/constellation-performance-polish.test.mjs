import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const scene = read("src/components/home/EternalConstellation.tsx");
const css = read("src/components/home/eternal-constellation.css");

test("1: static orbit needs neither observers nor animation frame work", () => {
  assert.doesNotMatch(scene, /IntersectionObserver|visibilitychange|requestAnimationFrame|setInterval/);
  assert.doesNotMatch(css, /@keyframes|\banimation(?:-[\w-]+)?:|will-change:/);
});
test("2: static geometry preserves the tilted ellipses and central mark", () => {
  assert.match(css, /transform: rotate\(-21deg\)/);
  assert.match(css, /transform: rotate\(19deg\)/);
  assert.match(css, /transform: translate\(-50%, -50%\)/);
});
test("3: palette styling preserves the logo and five colors", () => {
  assert.match(css, /hsl\(var\(--primary\)/);
  assert.match(css, /hsl\(var\(--accent\)/);
  const colors = read("src/styles/eternyx-palettes.css");
  for (const name of ["cyan","violet","emerald","bronze","rose"]) {
    assert.ok(colors.includes(":root[data-eternyx-palette='" + name + "']"));
  }
});
test("4: no decorative blur filters or hover glow on the static scene", () => {
  assert.doesNotMatch(css, /(?:backdrop-)?filter:\s*(?:blur|drop-shadow)/);
  assert.doesNotMatch(css, /\.eternyx-constellation__node:hover/);
});
test("5: narrow handsets use an in-flow readable legend while retaining original labels", () => {
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /font-size: \.75rem/);
  assert.match(css, /\.eternyx-constellation__nodes \.eternyx-constellation__node \{\s*position: static/);
  assert.match(css, /@media \(max-width: 390px\)/);
  assert.match(css, /eternyx-constellation__node-icon \{ width: 11px/);
  for (const label of ["SECURITY","DEVELOP","AI","WORKSPACE","CLOUD","AUTOMATE"]) {
    assert.ok(scene.includes('label: "' + label + '"'));
  }
});

test("6: forced colors preserve readable labels and outlines", () => {
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.match(css, /border-color: CanvasText/);
  assert.match(scene, /role="img"/);
  assert.match(scene, /aria-label="ETERNYX connected by design/);
});
