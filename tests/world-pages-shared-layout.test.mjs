import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

const worldPages = [
  { path: "src/pages/CybersecurityHub.tsx", idPrefix: "cyber-group", label: /Jump to a workbench group/ },
  { path: "src/pages/AIArsenal.tsx", idPrefix: "ai-group", label: /Jump to an AI studio group/ },
  { path: "src/components/developer/DeveloperCommandCenter.tsx", idPrefix: "dev-group", label: /Jump to a developer tool group/ },
  { path: "src/pages/CloudIntegrations.tsx", idPrefix: "integrations-group", label: /Jump to an infrastructure tool group/ },
  { path: "src/pages/EcosystemPillarPage.tsx", idPrefix: null, label: /related tools/ },
];

test("every world page lists its tools through the shared ToolGroupDirectory", async () => {
  for (const page of worldPages) {
    const source = await read(page.path);
    assert.match(source, /@\/components\/tools\/ToolGroupNav/, `${page.path} must import the shared tool directory`);
    assert.match(source, /ToolGroupDirectory/, `${page.path} must render ToolGroupDirectory`);
    const direct = /<ToolGroupDirectory[\s\S]*?groups=\{/.test(source);
    const aliased = /=\s*ToolGroupDirectory\s*</.test(source) && /groups=\{/.test(source);
    assert.ok(direct || aliased, `${page.path} must pass groups to ToolGroupDirectory`);
    if (page.idPrefix) {
      assert.ok(source.includes(`idPrefix="${page.idPrefix}"`), `${page.path} must set idPrefix="${page.idPrefix}"`);
      assert.match(source, page.label, `${page.path} must set an accessible jump-link label`);
    }
    assert.doesNotMatch(source, /href=\{`#/, `${page.path} must not hand-roll jump links; the shared component owns them`);
  }
});

test("ToolGroupDirectory owns numbering, jump links and empty-group filtering", async () => {
  const component = await read("src/components/tools/ToolGroupNav.tsx");
  assert.match(component, /groups\.filter\(\(group\) => group\.items\.length > 0\)/);
  assert.match(component, /visible\.length > 1 &&/, "jump links should only appear when more than one group is visible");
  assert.match(component, /`#\$\{idPrefix\}-\$\{group\.id\}`/);
  assert.match(component, /String\(index \+ 1\)\.padStart\(2, "0"\)/, "groups must be numbered");
  assert.match(component, /scroll-mt-28/);
  assert.match(component, /key=\{getKey\(item\)\}/, "items must be keyed through getKey");
});