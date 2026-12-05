import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCommandDestinations, searchCommandDestinations } from "../src/lib/commandDestinations.mjs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const tools = JSON.parse(read("src/data/toolRegistry.json"));
const app = read("src/App.tsx");

test("commands resolve only to declared static routes and account-only tools require sign-in", () => {
  const guests = buildCommandDestinations(tools, [], false);
  const signed = buildCommandDestinations(tools, [], true);
  assert.ok(signed.length > guests.length);
  assert.ok(signed.every(item => app.includes('path="' + item.route + '"')));
  assert.ok(guests.every(item => item.access !== "Signed-in account"));
  assert.ok(signed.some(item => item.route === "/account"));
  assert.ok(!guests.some(item => item.route === "/account"));
  assert.ok(signed.every(item => !item.route.startsWith("/admin")));
});
test("unknown access and unsafe routes fail closed even for signed-in users", () => {
  const malicious = [
    {name:"External", route:"//evil.example", access:"Public"},
    {name:"Admin", route:"/admin/users", access:"Public"},
    {name:"Traversal", route:"/workspace/../admin", access:"Public"},
    {name:"Unknown", route:"/private", access:"Administrator"},
    {name:"Dynamic", route:"/test/:id", access:"Public"},
    {name:"Query", route:"/workspace?secret=yes", access:"Public"},
  ];
  const result = buildCommandDestinations(malicious, [], true);
  assert.ok(malicious.every(t => !result.some(item => item.title === t.name)));
});
test("multiword search ranks exact titles, retains distinct tools sharing routes, and never invents a result", () => {
  const entries = buildCommandDestinations(tools, [], false);
  assert.equal(searchCommandDestinations(entries, "JSON formatter")[0].title, "JSON formatter");
  assert.equal(searchCommandDestinations(entries, "repository GitHub")[0].title, "GitHub repository hub");
  assert.ok(entries.filter(x => x.route === "/developer-studio").length > 1);
  assert.deepEqual(searchCommandDestinations(entries, "zzzznotfound"), []);
  assert.equal(searchCommandDestinations(entries, "", 3).length, 3);
  assert.ok(searchCommandDestinations(entries, "").length <= 12);
});
test("command shell preserves auth route exclusion and uses the existing accessible dialog", () => {
  const component = read("src/components/UniverseCommandSearch.tsx");
  assert.match(read("src/components/MobileResponsiveNavigation.tsx"), /location\.pathname !== '\/reset-password' && <UniverseCommandSearch \/>/);
  assert.match(component, /<DialogTitle/);
  assert.match(component, /<DialogDescription/);
  assert.match(component, /event\.isComposing/);
  assert.match(component, /contenteditable/);
  assert.match(component, /navigate\(item\.route\)/);
  assert.doesNotMatch(component, /fetch\(|localStorage|supabase\./);
});
