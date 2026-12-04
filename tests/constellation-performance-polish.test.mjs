import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const scene = read("src/components/home/EternalConstellation.tsx");
const css = read("src/components/home/eternal-constellation.css");

test("1: orbit is suspended offscreen and cleans up its observer", () => {
  assert.match(scene, /IntersectionObserver/);
  assert.match(scene, /observer\.observe\(element\)/);
  assert.match(scene, /observer\.disconnect\(\)/);
  assert.match(scene, /data-motion=\{inView && pageVisible \? "running" : "paused"\}/);
  assert.match(css, /animation-play-state: paused !important/);
});
test("2: hidden tabs suspend motion and the core stays fixed", () => {
  assert.match(scene, /document\.hidden/);
  assert.match(scene, /document\.addEventListener\("visibilitychange", update\)/);
  assert.match(scene, /document\.removeEventListener\("visibilitychange", update\)/);
  const core = css.split(".eternyx-constellation__core {")[1].split("}")[0];
  assert.match(core, /transform: translate\(-50%, -50%\)/);
  assert.doesNotMatch(core, /animation:/);
});
test("3: palette styling preserves the logo and five colors", () => {
  assert.match(css, /hsl\(var\(--primary\)/);
  assert.match(css, /hsl\(var\(--accent\)/);
  const colors = read("src/styles/eternyx-palettes.css");
  for (const name of ["cyan","violet","emerald","bronze","rose"]) {
    assert.ok(colors.includes(":root[data-eternyx-palette='" + name + "']"));
  }
});
test("4: no additional decorative blur or hover glow on the animated scene", () => {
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
