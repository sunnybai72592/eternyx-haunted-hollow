import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/pdf/pdfTools.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const url = "data:text/javascript;base64," + Buffer.from(compiled).toString("base64");

const { assertWithinSizeBudget, formatBytes, parsePageSpec } = await import(url);

test("page specs parse ranges, singletons and duplicates into 0-based indices", () => {
  assert.deepEqual(parsePageSpec("1-3, 5", 5), [0, 1, 2, 4]);
  assert.deepEqual(parsePageSpec("  ", 5), []);
  assert.deepEqual(parsePageSpec("3-1", 5), [0, 1, 2], "reversed ranges are normalised");
  assert.deepEqual(parsePageSpec("1,1,2", 5), [0, 1], "duplicates collapse");
  assert.deepEqual(parsePageSpec("2 - 4", 5), [1, 2, 3], "spaces around the dash are allowed");
});

test("page specs reject numbers outside the document", () => {
  assert.throws(() => parsePageSpec("0", 5), /outside 1/);
  assert.throws(() => parsePageSpec("8", 5), /outside 1/);
  assert.throws(() => parsePageSpec("1-8", 5), /only has 5 page/);
  assert.throws(() => parsePageSpec("abc", 5), /not a page or range/);
  assert.throws(() => parsePageSpec("1--2", 5), /not a page or range/);
});

test("byte formatting is human, bounded and safe for bad input", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(-10), "0 B");
  assert.equal(formatBytes(Number.NaN), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(10 * 1024 * 1024), "10 MB");
  assert.equal(formatBytes(5 * 1024 * 1024 * 1024 * 1024), "5120 GB", "units stop at GB");
});

test("the batch size budget blocks oversized selections and allows small ones", () => {
  assert.doesNotThrow(() => assertWithinSizeBudget([{ size: 1024 }, { size: 2048 }]));
  assert.throws(
    () => assertWithinSizeBudget([{ size: 80 * 1024 * 1024 }, { size: 80 * 1024 * 1024 }]),
    /keep a batch under/,
  );
});
