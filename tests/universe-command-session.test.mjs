import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { commandSessionScope, destinationKey, resolveSavedDestinations, rememberDestination, toggleFavorite, FAVORITE_LIMIT, RECENT_LIMIT } from "../src/lib/commandSession.mjs";
import { buildCommandDestinations } from "../src/lib/commandDestinations.mjs";

const tools = JSON.parse(readFileSync(new URL("../src/data/toolRegistry.json", import.meta.url), "utf8"));
const guest = buildCommandDestinations(tools, [], false);
const signed = buildCommandDestinations(tools, [], true);

test("only matching authenticated user and session form an account scope", () => {
  assert.equal(commandSessionScope(false, null, null), "guest");
  assert.equal(commandSessionScope(true, "a", "a"), "account:a");
  assert.notEqual(commandSessionScope(true, "a", "a"), commandSessionScope(true, "b", "b"));
  for (const args of [[true, "a", "b"], [true, "a", null], [false, "a", "a"], [true, null, null]]) assert.equal(commandSessionScope(...args), "unverified");
});
test("favorites are explicitly toggled, bounded and allow-listed", () => {
  let keys = [];
  for (const item of guest.slice(0, 20)) keys = toggleFavorite(keys, item, guest);
  assert.equal(keys.length, FAVORITE_LIMIT);
  assert.equal(toggleFavorite(keys, guest[0], guest).length, FAVORITE_LIMIT - 1);
  assert.deepEqual(toggleFavorite(keys, {...guest[0]}, guest), keys);
  assert.deepEqual(resolveSavedDestinations(["https://evil.example", "missing", ...keys, keys[0]], guest).map(destinationKey), keys);
});
test("recent commands are bounded, move duplicates first, and do not re-admit protected entries", () => {
  let keys = [];
  for (const item of signed.slice(0, 20)) keys = rememberDestination(keys, item, signed, RECENT_LIMIT);
  assert.equal(keys.length, RECENT_LIMIT);
  const first = signed[13];
  keys = rememberDestination(keys, first, signed, RECENT_LIMIT);
  assert.equal(keys[0], destinationKey(first));
  assert.equal(new Set(keys).size, keys.length);
  const privateItem = signed.find(item => item.route === "/account");
  assert.ok(privateItem);
  assert.deepEqual(resolveSavedDestinations([destinationKey(privateItem)], guest), []);
  assert.deepEqual(rememberDestination(keys, privateItem, guest, RECENT_LIMIT), keys);
});
test("the command shell remounts on principal change and stores no persistent navigation history", () => {
  const component = readFileSync(new URL("../src/components/UniverseCommandSearch.tsx", import.meta.url), "utf8");
  assert.match(component, /<CommandSession key=\{scope\}/);
  assert.match(component, /commandSessionScope\(isAuthenticated, user\?\.id, session\?\.user\?\.id\)/);
  assert.match(component, /setRecent\(previous => rememberDestination/);
  assert.doesNotMatch(component, /localStorage|sessionStorage|indexedDB|fetch\(|supabase\./);
});
