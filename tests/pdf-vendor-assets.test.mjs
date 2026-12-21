import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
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

test("vendored libraries are not package dependencies, so frozen lockfiles stay in sync", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const declared = { ...pkg.dependencies, ...pkg.devDependencies };
  for (const name of ["pdf-lib", "pdfjs-dist", "mammoth"]) {
    assert.ok(!(name in declared), `${name} is served from public/vendor and must not be installed from npm`);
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

test("vendored pdf-lib really merges, rotates and numbers pages", async () => {
  const dir = mkdtempSync(join(tmpdir(), "eternyx-vendor-"));
  const modulePath = join(dir, "pdf-lib.mjs");
  try {
    copyFileSync(join(root, "public/vendor/pdf-lib.esm.min.js"), modulePath);
    const { PDFDocument, degrees, rgb, StandardFonts } = await import(pathToFileURL(modulePath).href);

    const makeDoc = async (pages) => {
      const doc = await PDFDocument.create();
      for (let i = 0; i < pages; i += 1) doc.addPage([300, 400]);
      return doc.save();
    };

    const first = await PDFDocument.load(await makeDoc(2));
    const second = await PDFDocument.load(await makeDoc(3));
    const merged = await PDFDocument.create();
    for (const source of [first, second]) {
      const pages = await merged.copyPages(source, source.getPageIndices());
      pages.forEach((page) => merged.addPage(page));
    }
    assert.equal(merged.getPageCount(), 5, "merge must combine every page");

    merged.getPages()[0].setRotation(degrees(90));
    assert.equal(merged.getPages()[0].getRotation().angle, 90, "rotation must be applied");

    const font = await merged.embedFont(StandardFonts.Helvetica);
    merged.getPages().forEach((page, index) => {
      page.drawText(`${index + 1} / 5`, { x: 10, y: 12, size: 10, font, color: rgb(0.3, 0.3, 0.3) });
    });
    const bytes = await merged.save();
    assert.ok(bytes.length > 500, "saved PDF must be non-trivial");

    const reloaded = await PDFDocument.load(bytes);
    assert.equal(reloaded.getPageCount(), 5, "saved PDF must reload with all pages");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
