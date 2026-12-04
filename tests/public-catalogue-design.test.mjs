import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const explore = read("src/pages/Explore.tsx");
const hub = read("src/pages/enhanced/SubscriptionHub.tsx");
const tiers = read("src/components/enhanced/SubscriptionTiers.tsx");

test("public catalogue uses shared palette surfaces and display scale without fixed legacy colors", () => {
  for (const page of [explore, hub, tiers]) {
    assert.match(page, /bg-(?:card|background)/);
    assert.doesNotMatch(page, /(?:bg|text|border|ring)-(?:cyan|slate|violet)-\d/);
    assert.doesNotMatch(page, /bg-\[#[0-9a-f]{6}\]/i);
    assert.match(page, /--eternyx-type-/);
  }
  assert.match(explore, /radial-gradient\(ellipse at 90% 10%, hsl\(var\(--primary\)/);
  assert.match(explore, /min-h-11 w-full min-w-0/);
  assert.match(explore, /No production verification claimed/);
});
test("subscription layout uses a responsive four-tab grid and accessible minimum heights", () => {
  assert.match(hub, /aria-label="Subscription sections"/);
  assert.match(hub, /grid h-auto w-full grid-cols-2.*sm:grid-cols-4/);
  assert.equal((hub.match(/<TabsTrigger value="[^"]+" className="min-h-11/g) ?? []).length, 4);
  assert.doesNotMatch(hub, /glitch/);
});
test("presentation retains sandbox-only payment and unverified-usage safeguards", () => {
  assert.match(hub, /if \(!sandboxProvider\)/);
  assert.match(hub, /testCheckoutEnabled=\{sandboxProvider !== null\}/);
  assert.match(hub, /sandboxCheckoutEndpoint\(sandboxProvider\)/);
  assert.match(hub, /Usage reporting is not available yet/);
  assert.match(tiers, /Live subscriptions are not for sale/);
  assert.match(tiers, /No real card charges are supported/);
  assert.match(tiers, /disabled className="w-full"/);
});
