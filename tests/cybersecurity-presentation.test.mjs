import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const hub = read("src/pages/CybersecurityHub.tsx");
test("security directory preserves the six domains and all 28 disclosed destinations", () => {
  const list = hub.split("const destinations: Destination[] = [")[1].split("\n];")[0];
  assert.equal((list.match(/\n    limitation: "/g) ?? []).length, 28);
  assert.equal((list.match(/\n    mode: "/g) ?? []).length, 28);
  assert.equal((hub.match(/number: "0[1-6]"/g) ?? []).length, 6);
  assert.match(hub, /\{destination\.limitation\}/);
  assert.match(hub, /Responsible testing boundary/);
  assert.match(hub, /explicitly authorized to assess/);
});
test("security directory uses shared type, visible focus and calm surfaces", () => {
  const render = hub.slice(hub.indexOf("  return ("));
  assert.doesNotMatch(render, /<main\b|text-\[(?:10|11)px\]|text-xs|text-transparent|blur-\[110px\]|bg-gradient/);
  assert.match(render, /--eternyx-type-display/);
  assert.match(render, /role="status"/);
  assert.match(render, /focus-visible:ring-2/);
  assert.match(render, /aria-labelledby="cyber-workbenches-heading"/);
  assert.match(render, /aria-label="Filter security workbenches by execution type"/);
});
