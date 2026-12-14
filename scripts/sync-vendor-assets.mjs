/*
 * Copies the heavy browser-only libraries used by the PDF toolkit out of
 * node_modules into public/vendor so they are served as static files instead of
 * being bundled. Bundling all three together exceeded the memory limit of the
 * Cloudflare Workers build container. Keeping them as static assets keeps the
 * JS build graph small; the app only fetches them when a PDF tool is used.
 *
 * Runs automatically before dev/build (see package.json pre* scripts) and from
 * the Cloudflare build script, so the generated files never need committing.
 */
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const VENDOR_ASSETS = [
  ["node_modules/pdf-lib/dist/pdf-lib.esm.min.js", "pdf-lib.esm.min.js"],
  ["node_modules/pdfjs-dist/build/pdf.min.mjs", "pdf.min.mjs"],
  ["node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
  ["node_modules/mammoth/mammoth.browser.min.js", "mammoth.browser.min.js"],
];

export function syncVendorAssets() {
  const outDir = join(root, "public", "vendor");
  mkdirSync(outDir, { recursive: true });
  for (const [source, target] of VENDOR_ASSETS) {
    copyFileSync(join(root, source), join(outDir, target));
  }
  return VENDOR_ASSETS.map(([, target]) => target);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const target of syncVendorAssets()) console.log(`vendor: public/vendor/${target}`);
}
