import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("admin activity feed announces partial loads politely and hard failures assertively", async () => {
  const page = await read("src/pages/AdminOverview.tsx");
  assert.match(page, /role="status"[^>]*>[\s\S]*?Some activity data could not be loaded\./, "partial load must stay a polite status region");
  assert.match(page, /role="alert"[^>]*>[\s\S]*?Activity could not be loaded\./, "a total load failure must be announced as an alert");
  assert.match(page, /bugError && enquiryError && activity\.length === 0/, "the alert only applies when both feeds failed and nothing is shown");
  assert.match(page, /Loading platform activity…/, "the in-flight placeholder must remain");
  assert.match(page, /The support and enquiry feeds are unavailable; refresh to try again\./, "the alert must explain the failure and the recovery step");
});