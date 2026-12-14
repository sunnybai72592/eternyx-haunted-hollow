/*
 * Copies the heavy browser-only libraries used by the PDF toolkit out of
 * node_modules into public/vendor so they are served as static files instead of
 * being bundled. Bundling all three together exceeded the Cloudflare Workers
 * build container's memory limit. Keeping them as static assets keeps the JS
 * build graph small; the app only fetches them when a PDF tool is used.
 *
 * Runs automatically before dev/build (see package.json pre* scripts), so the
 * generated files never need to be committed.
 */
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "vendor");

const assets = [
  ["node_modules/pdf-lib/dist/pdf-lib.esm.min.js", "pdf-lib.esm.min.js"],
  ["node_modules/pdfjs-dist/build/pdf.min.mjs", "pdf.min.mjs"],
  ["node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
  ["node_modules/mammoth/mammoth.browser.min.js", "mammoth.browser.min.js"],
];

mkdirSync(outDir, { recursive: true });
for (const [source, target] of assets) {
  copyFileSync(join(root, source), join(outDir, target));
  console.log(`vendor: ${source} -> public/vendor/${target}`);
}
