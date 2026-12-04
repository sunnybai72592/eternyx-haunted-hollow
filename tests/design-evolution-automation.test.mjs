import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
test("Automation uses readable semantic surfaces and retains explicit local execution", () => {
  const page = read("src/pages/EcosystemPillarPage.tsx");
  const studio = read("src/components/AutomationWorkflowStudio.tsx");
  const cleaner = read("src/components/LineWorkflow.tsx");
  assert.doesNotMatch(studio, /bg-gradient|text-emerald-\d/);
  assert.match(page, /--eternyx-type-display/);
  assert.match(studio, /--eternyx-type-h1/);
  assert.match(studio, /h-11 w-11 shrink-0/);
  assert.match(studio, /All processing is synchronous in this browser/);
  assert.match(studio, /onClick=\{execute\}/);
  assert.match(studio, /<AutomationCloudPanel steps=\{steps\} input=\{input\}/);
  assert.match(cleaner, /Anyone using the profile can open it/);
  assert.match(cleaner, /md:grid-cols-2/);
});
