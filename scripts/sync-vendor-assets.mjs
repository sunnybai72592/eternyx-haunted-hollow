/*
 * Pins the heavy browser-only libraries used by the PDF toolkit as static files
 * in public/vendor, instead of bundling them or installing them at build time.
 *
 * Why: bundling pdf-lib, pdf.js and mammoth together exceeded the memory limit
 * of the Cloudflare Workers build container, and pdfjs-dist additionally pulls
 * in a native optional dependency (canvas) that is fragile in build containers.
 * Serving them as static assets keeps the JS build graph small and makes the
 * build independent of node_modules, while the app only fetches a library when
 * a PDF tool actually needs it.
 *
 * The files are committed. This script refreshes them from node_modules when it
 * is present (e.g. after a dependency bump) and always verifies they exist, so
 * the build fails loudly rather than shipping tools that 404 at runtime.
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "vendor");

export const VENDOR_ASSETS = [
  ["node_modules/pdf-lib/dist/pdf-lib.esm.min.js", "pdf-lib.esm.min.js"],
  ["node_modules/pdfjs-dist/build/pdf.min.mjs", "pdf.min.mjs"],
  ["node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
  ["node_modules/mammoth/mammoth.browser.min.js", "mammoth.browser.min.js"],
];

export function syncVendorAssets() {
  mkdirSync(outDir, { recursive: true });
  for (const [source, target] of VENDOR_ASSETS) {
    const from = join(root, source);
    const to = join(outDir, target);
    if (existsSync(from)) copyFileSync(from, to);
    if (!existsSync(to) || statSync(to).size === 0) {
      throw new Error(`Missing pinned vendor asset public/vendor/${target}. Restore it or reinstall dependencies.`);
    }
  }
  return VENDOR_ASSETS.map(([, target]) => target);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const target of syncVendorAssets()) console.log(`vendor: public/vendor/${target}`);
}
