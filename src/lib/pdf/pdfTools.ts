/**
 * Client-side PDF toolkit.
 *
 * Everything here runs entirely in the browser: no upload, no server, no
 * credits, no third-party account. Files never leave the device. This is what
 * lets the Education document tools stay free, private and instant.
 */
/*
 * Heavy PDF libraries are served as static assets from /vendor instead of being
 * bundled. Bundling pdf-lib, pdf.js and mammoth together pushed the production
 * build over the memory limit of the Cloudflare Workers build container, so the
 * build failed even though the app worked. Loading them on demand from public
 * files keeps them out of the JS build graph entirely; nothing is fetched until
 * the user actually runs a tool that needs it.
 */
type PdfLib = typeof import("pdf-lib");
let pdfLibPromise: Promise<PdfLib> | null = null;
function loadPdfLib(): Promise<PdfLib> {
  if (!pdfLibPromise) {
    pdfLibPromise = import(/* @vite-ignore */ `${import.meta.env.BASE_URL}vendor/pdf-lib.esm.min.js`)
      .then((module: any) => (module.default ?? module) as PdfLib);
  }
  return pdfLibPromise;
}

export type PdfFile = { name: string; bytes: ArrayBuffer | Uint8Array };

const MAX_TOTAL_BYTES = 120 * 1024 * 1024;

export function assertWithinSizeBudget(files: { size: number }[]) {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > MAX_TOTAL_BYTES) {
    throw new Error(
      `These files total ${formatBytes(total)}. Please keep a batch under ${formatBytes(
        MAX_TOTAL_BYTES,
      )} and try again.`,
    );
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exponent);
  return `${value >= 10 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`;
}

/** Parse a friendly page spec such as "1-3, 5, 8-10" into 0-based indices. */
export function parsePageSpec(spec: string, pageCount: number): number[] {
  const cleaned = spec.trim();
  if (!cleaned) return [];
  const seen = new Set<number>();
  const result: number[] = [];
  for (const rawPart of cleaned.split(",")) {
    const part = rawPart.trim();
    if (!part) continue;
    const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start < 1 || end < 1) throw new Error(`Page numbers start at 1. Check "${part}".`);
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let page = lo; page <= hi; page += 1) {
        if (page > pageCount) throw new Error(`This document only has ${pageCount} page(s).`);
        if (!seen.has(page - 1)) {
          seen.add(page - 1);
          result.push(page - 1);
        }
      }
      continue;
    }
    if (/^\d+$/.test(part)) {
      const page = Number(part);
      if (page < 1 || page > pageCount) {
        throw new Error(`Page ${page} is outside 1–${pageCount}.`);
      }
      if (!seen.has(page - 1)) {
        seen.add(page - 1);
        result.push(page - 1);
      }
      continue;
    }
    throw new Error(`"${part}" is not a page or range. Try "1-3, 5".`);
  }
  return result;
}

async function loadDoc(file: PdfFile) {
  const { PDFDocument } = await loadPdfLib();
  try {
    return await PDFDocument.load(file.bytes, { ignoreEncryption: true });
  } catch {
    throw new Error(
      `"${file.name}" could not be read. It may be password-protected or corrupted.`,
    );
  }
}

export async function readPageCount(file: PdfFile): Promise<number> {
  const doc = await loadDoc(file);
  return doc.getPageCount();
}

/** Merge PDFs in the order given. */
export async function mergePdfs(files: PdfFile[]): Promise<Uint8Array> {
  if (files.length < 2) throw new Error("Choose at least two PDF files to merge.");
  const { PDFDocument } = await loadPdfLib();
  const merged = await PDFDocument.create();
  for (const file of files) {
    const source = await loadDoc(file);
    const pages = await merged.copyPages(source, source.getPageIndices());
    pages.forEach((page) => merged.addPage(page));
  }
  merged.setProducer("Eternyx PDF Toolkit");
  return merged.save();
}

/** Keep only the pages listed (0-based) and return a new PDF. */
export async function extractPages(file: PdfFile, indices: number[]): Promise<Uint8Array> {
  if (!indices.length) throw new Error("Select at least one page to keep.");
  const { PDFDocument } = await loadPdfLib();
  const source = await loadDoc(file);
  const out = await PDFDocument.create();
  const pages = await out.copyPages(source, indices);
  pages.forEach((page) => out.addPage(page));
  return out.save();
}

/** Split one PDF into single-page PDFs. */
export async function splitToPages(file: PdfFile): Promise<{ page: number; bytes: Uint8Array }[]> {
  const { PDFDocument } = await loadPdfLib();
  const source = await loadDoc(file);
  const total = source.getPageCount();
  const results: { page: number; bytes: Uint8Array }[] = [];
  for (let index = 0; index < total; index += 1) {
    const out = await PDFDocument.create();
    const [page] = await out.copyPages(source, [index]);
    out.addPage(page);
    results.push({ page: index + 1, bytes: await out.save() });
  }
  return results;
}

/** Delete the pages listed (0-based). */
export async function deletePages(file: PdfFile, indices: number[]): Promise<Uint8Array> {
  const source = await loadDoc(file);
  const remove = new Set(indices);
  const keep = source.getPageIndices().filter((index) => !remove.has(index));
  if (!keep.length) throw new Error("You cannot remove every page. Keep at least one.");
  const { PDFDocument } = await loadPdfLib();
  const out = await PDFDocument.create();
  const pages = await out.copyPages(source, keep);
  pages.forEach((page) => out.addPage(page));
  return out.save();
}

/** Rotate the given pages (0-based) by 90/180/270 degrees. */
export async function rotatePages(
  file: PdfFile,
  indices: number[],
  angle: 90 | 180 | 270,
): Promise<Uint8Array> {
  const { degrees } = await loadPdfLib();
  const doc = await loadDoc(file);
  const targets = indices.length ? indices : doc.getPageIndices();
  const pages = doc.getPages();
  for (const index of targets) {
    const page = pages[index];
    if (!page) continue;
    const current = page.getRotation().angle ?? 0;
    page.setRotation(degrees((current + angle) % 360));
  }
  return doc.save();
}

/** Reorder pages. `order` is a list of 0-based indices in the desired order. */
export async function reorderPages(file: PdfFile, order: number[]): Promise<Uint8Array> {
  const source = await loadDoc(file);
  const total = source.getPageCount();
  const unique = new Set(order);
  if (order.length !== total || unique.size !== total) {
    throw new Error("The page order must list every page exactly once.");
  }
  const { PDFDocument } = await loadPdfLib();
  const out = await PDFDocument.create();
  const pages = await out.copyPages(source, order);
  pages.forEach((page) => out.addPage(page));
  return out.save();
}

/** Add a page-number footer to every page. */
export async function addPageNumbers(file: PdfFile): Promise<Uint8Array> {
  const { StandardFonts, rgb } = await loadPdfLib();
  const doc = await loadDoc(file);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  pages.forEach((page, index) => {
    const { width } = page.getSize();
    const label = `${index + 1} / ${pages.length}`;
    const size = 10;
    const textWidth = font.widthOfTextAtSize(label, size);
    page.drawText(label, {
      x: width / 2 - textWidth / 2,
      y: 18,
      size,
      font,
      color: rgb(0.35, 0.4, 0.45),
    });
  });
  return doc.save();
}

/** Convert images (JPG/PNG) into a PDF, one image per page, honouring page size. */
export async function imagesToPdf(
  files: { name: string; bytes: ArrayBuffer; type: string }[],
  options: { pageSize: "fit" | "a4"; margin: number } = { pageSize: "fit", margin: 24 },
): Promise<Uint8Array> {
  if (!files.length) throw new Error("Choose at least one image.");
  const { PDFDocument } = await loadPdfLib();
  const doc = await PDFDocument.create();
  const A4 = { width: 595.28, height: 841.89 };
  for (const file of files) {
    const bytes = new Uint8Array(file.bytes);
    const isPng = /png/i.test(file.type) || /\.png$/i.test(file.name);
    const image = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    if (options.pageSize === "a4") {
      const page = doc.addPage([A4.width, A4.height]);
      const margin = options.margin;
      const maxW = A4.width - margin * 2;
      const maxH = A4.height - margin * 2;
      const scale = Math.min(maxW / image.width, maxH / image.height, 1);
      const w = image.width * scale;
      const h = image.height * scale;
      page.drawImage(image, {
        x: (A4.width - w) / 2,
        y: (A4.height - h) / 2,
        width: w,
        height: h,
      });
    } else {
      const page = doc.addPage([image.width, image.height]);
      page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
    }
  }
  doc.setProducer("Eternyx PDF Toolkit");
  return doc.save();
}

/** Render PDF pages to images (JPG/PNG) using pdf.js, entirely in the browser. */
export async function pdfToImages(
  bytes: ArrayBuffer | Uint8Array,
  options: { scale?: number; format?: "jpeg" | "png"; quality?: number } = {},
): Promise<{ page: number; blob: Blob; width: number; height: number }[]> {
  const pdfjs = await loadPdfJs();
  const data = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes);
  const pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const scale = options.scale ?? 2;
  const format = options.format ?? "jpeg";
  const quality = options.quality ?? 0.92;
  const output: { page: number; blob: Blob; width: number; height: number }[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not create a canvas for rendering.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: context, viewport, canvas }).promise;
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("Image export failed."))),
        format === "png" ? "image/png" : "image/jpeg",
        quality,
      );
    });
    output.push({ page: pageNumber, blob, width: canvas.width, height: canvas.height });
    page.cleanup();
  }
  await pdf.destroy();
  return output;
}

/** Extract the plain text of every page (useful for copy/paste and study notes). */
export async function pdfToText(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const pdfjs = await loadPdfJs();
  const data = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes);
  const pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    pages.push(text);
    page.cleanup();
  }
  await pdf.destroy();
  return pages.join("\n\n");
}

/** Convert a .docx file to clean, self-contained HTML using mammoth. */
export async function docxToHtml(file: { bytes: ArrayBuffer }): Promise<{ html: string; messages: string[] }> {
  const mammoth = await loadMammoth();
  const result = await mammoth.convertToHtml({ arrayBuffer: file.bytes });
  return {
    html: result.value,
    messages: (result.messages ?? []).map((message: { message: string }) => message.message),
  };
}

/** Trigger a browser download for generated bytes/blobs. */
export function downloadBlob(data: Blob | Uint8Array, filename: string, mime = "application/pdf") {
  const blob = data instanceof Blob ? data : new Blob([data as unknown as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadZip(entries: { name: string; data: Uint8Array }[], filename: string): void {
  // Minimal store-only ZIP writer so we never pull a heavy dependency for this.
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const crcTable = buildCrcTable();

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const body = entry.data;
    const crc = crc32(body, crcTable);
    const local = new Uint8Array(30 + nameBytes.length);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0, true);
    dv.setUint16(8, 0, true);
    dv.setUint16(10, 0, true);
    dv.setUint16(12, 0, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, body.length, true);
    dv.setUint32(22, body.length, true);
    dv.setUint16(26, nameBytes.length, true);
    dv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    chunks.push(local, body);

    const centralEntry = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralEntry.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, body.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralEntry.set(nameBytes, 46);
    central.push(centralEntry);

    offset += local.length + body.length;
  }

  const centralStart = offset;
  let centralSize = 0;
  for (const entry of central) {
    chunks.push(entry);
    centralSize += entry.length;
  }
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralStart, true);
  chunks.push(end);

  const blob = new Blob(chunks as BlobPart[], { type: "application/zip" });
  downloadBlob(blob, filename, "application/zip");
}

function buildCrcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

function crc32(bytes: Uint8Array, table: Uint32Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

let pdfjsPromise: Promise<any> | null = null;
async function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const base = import.meta.env.BASE_URL;
      const pdfjs = await import(/* @vite-ignore */ `${base}vendor/pdf.min.mjs`);
      pdfjs.GlobalWorkerOptions.workerSrc = `${base}vendor/pdf.worker.min.mjs`;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

let mammothPromise: Promise<any> | null = null;
async function loadMammoth() {
  if (!mammothPromise) {
    mammothPromise = new Promise((resolve, reject) => {
      const existing = (window as any).mammoth;
      if (existing) return resolve(existing);
      const script = document.createElement("script");
      script.src = `${import.meta.env.BASE_URL}vendor/mammoth.browser.min.js`;
      script.async = true;
      script.onload = () => resolve((window as any).mammoth);
      script.onerror = () => reject(new Error("Could not load the Word converter. Check your connection and try again."));
      document.head.appendChild(script);
    });
  }
  return mammothPromise;
}
