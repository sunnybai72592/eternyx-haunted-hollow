import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { VENDOR_ASSETS, syncVendorAssets } from "../scripts/sync-vendor-assets.mjs";

const root = new URL("..", import.meta.url).pathname;

test("heavy PDF libraries stay out of the bundle as pinned static assets", () => {
  const source = readFileSync(join(root, "src/lib/pdf/pdfTools.ts"), "utf8");
  assert.doesNotMatch(source, /from\s+["']pdf-lib["']/, "pdf-lib must be loaded on demand");
  assert.doesNotMatch(source, /import\(\s*["']pdfjs-dist/, "pdf.js must load from /vendor");
  assert.doesNotMatch(source, /import\(\s*["']mammoth/, "mammoth must load from /vendor");
  for (const [, target] of VENDOR_ASSETS) {
    assert.match(source, new RegExp(`vendor/${target.replace(/\./g, "\\.")}`), `${target} must be fetched from /vendor`);
  }
});

test("every vendored browser library is committed and non-empty", () => {
  for (const [source, target] of VENDOR_ASSETS) {
    const file = join(root, "public/vendor", target);
    assert.ok(existsSync(file), `public/vendor/${target} is missing; run node scripts/sync-vendor-assets.mjs`);
    assert.ok(statSync(file).size > 1000, `public/vendor/${target} looks truncated`);
    assert.ok(existsSync(join(root, source)) || existsSync(file), "asset must be restorable or already pinned");
  }
});

test("syncing vendor assets is idempotent and never throws for pinned files", () => {
  const targets = syncVendorAssets();
  assert.deepEqual(targets, VENDOR_ASSETS.map(([, target]) => target));
  assert.deepEqual(syncVendorAssets(), targets);
});

test("no production backend reference leaks into vendored libraries", () => {
  for (const [, target] of VENDOR_ASSETS) {
    const content = readFileSync(join(root, "public/vendor", target), "utf8");
    assert.ok(!content.includes("wcncuarekaofmfurbtbh"), `${target} must not reference production`);
    assert.doesNotMatch(content, /sb_secret_[A-Za-z0-9_-]{10,}/, `${target} must not contain private keys`);
  }
});
