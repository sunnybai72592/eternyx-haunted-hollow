import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

const ADMIN_ROUTES = [
  "/admin",
  "/admin/bug-reports",
  "/admin/enquiries",
  "/admin/service-requests",
  "/admin/users",
  "/admin/security",
  "/admin/education",
  "/admin/education/courses",
];

test("every /admin route requires an authenticated user and the database admin guard", async () => {
  const source = await read("src/App.tsx");
  const routes = source
    .split("\n")
    .filter((line) => /<Route\s+path="\/admin(?:"|\/)/.test(line));

  assert.equal(routes.length, ADMIN_ROUTES.length, `expected ${ADMIN_ROUTES.length} admin routes, found ${routes.length}`);

  for (const path of ADMIN_ROUTES) {
    const line = routes.find((candidate) => candidate.includes(`path="${path}"`));
    assert.ok(line, `missing guarded route for ${path}`);
    assert.match(line, /<RequireAuth>/, `${path} must be wrapped in RequireAuth`);
    assert.match(line, /<AdminGuard>/, `${path} must be wrapped in AdminGuard`);
    assert.ok(
      line.indexOf("<RequireAuth>") < line.indexOf("<AdminGuard>"),
      `${path} must check authentication before the admin guard`,
    );
  }
});

test("AdminGuard fails closed and verifies the role against the database", async () => {
  const source = await read("src/components/AdminGuard.tsx");

  assert.match(source, /supabase\.rpc\('is_admin'\)/);
  assert.match(source, /if \(error\) throw error/);
  assert.match(source, /setIsAdmin\(data === true\)/);
  assert.match(source, /if \(active\) setIsAdmin\(false\)/);
  assert.match(source, /data !== true/);
  assert.doesNotMatch(source, /localStorage|sessionStorage|isAdmin:\s*true/);
});
