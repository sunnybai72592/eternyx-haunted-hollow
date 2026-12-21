# Vendored browser libraries

These are unmodified, minified browser builds of third-party open-source
libraries used by the Education PDF toolkit (`src/lib/pdf/pdfTools.ts`).

They are served as static files rather than bundled so the JavaScript build
stays small and does not depend on these packages being installed. The app
fetches each file on demand, only when a PDF tool needs it. Nothing is uploaded:
all processing happens in the browser.

| File | Package | Version | Licence |
| --- | --- | --- | --- |
| `pdf-lib.esm.min.js` | [pdf-lib](https://github.com/Hopding/pdf-lib) | 1.17.1 | MIT |
| `pdf.min.mjs` | [pdf.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`) | 4.8.69 | Apache-2.0 |
| `pdf.worker.min.mjs` | [pdf.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`) | 4.8.69 | Apache-2.0 |
| `mammoth.browser.min.js` | [mammoth.js](https://github.com/mwilliamson/mammoth.js) | 1.9.0 | BSD-2-Clause |

Refresh them from `node_modules` after a version bump with:

```
node scripts/sync-vendor-assets.mjs
```

Keep the versions above in sync when you do.
