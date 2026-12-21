import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("screen-reader detection does not assume every browser has a screen reader", async () => {
  const provider = await read("src/components/AccessibilityProvider.tsx");
  assert.doesNotMatch(provider, /speechSynthesis\s*!==\s*undefined/, "speechSynthesis exists in almost every browser and must not imply a screen reader");
  assert.match(provider, /\/NVDA\|JAWS\|VoiceOver\|TalkBack\|Orca\/i\.test\(window\.navigator\.userAgent\)/, "detection must key off user agents that identify a screen reader");
});

test("screen-reader announcements use a polite, atomic live region", async () => {
  const provider = await read("src/components/AccessibilityProvider.tsx");
  assert.match(provider, /setAttribute\('aria-live', 'polite'\)/);
  assert.match(provider, /setAttribute\('aria-atomic', 'true'\)/);
  assert.match(provider, /style\.left = '-10000px'/);
});