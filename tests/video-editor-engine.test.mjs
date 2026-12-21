import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/video/editorEngine.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const url = "data:text/javascript;base64," + Buffer.from(compiled).toString("base64");

const {
  DEFAULT_FILTER,
  DEFAULT_TRANSFORM,
  FILTER_PRESETS,
  ROADMAP_ONLY,
  activeClips,
  buildSrt,
  clipEnd,
  filterToCss,
  formatTime,
  makeClip,
  projectDuration,
} = await import(url);

const project = (clips) => ({ name: "t", width: 1280, height: 720, fps: 30, background: "#000", clips });
const textStyle = (content, extra = {}) => ({
  content, x: 50, y: 80, size: 32, color: "#fff", font: "sans", weight: 600, align: "center",
  animation: "none", stroke: 0, strokeColor: "#000", background: "none", backgroundOpacity: 0, ...extra,
});

test("every filter preset merges onto a complete filter state", () => {
  for (const [name, preset] of Object.entries(FILTER_PRESETS)) {
    const css = filterToCss({ ...DEFAULT_FILTER, ...preset });
    assert.match(css, /brightness\(/, `${name} must produce a CSS filter string`);
    assert.ok(!css.includes("NaN") && !css.includes("undefined"), `${name} must not produce invalid CSS`);
  }
  assert.equal(
    filterToCss(DEFAULT_FILTER),
    "brightness(1) contrast(1) saturate(1) hue-rotate(0deg) blur(0px) sepia(0) grayscale(0)",
  );
});

test("clips default to a sane, video-first transform and layer order", () => {
  const video = makeClip("video", "a.mp4", "blob:a");
  const text = makeClip("text", "Caption", "");
  assert.deepEqual(video.transform, DEFAULT_TRANSFORM);
  assert.equal(video.duration, 5);
  assert.equal(video.layer, 0);
  assert.equal(text.duration, 3);
  assert.ok(text.layer > video.layer, "text must sit above video");
  assert.notEqual(video.id, text.id);
});

test("timeline duration and active clips respect start, duration and layer order", () => {
  const a = makeClip("video", "a.mp4", "blob:a", { start: 0, duration: 5, layer: 0 });
  const b = makeClip("image", "b.png", "blob:b", { start: 2, duration: 4, layer: 1 });
  const c = makeClip("text", "c", "", { start: 6, duration: 2, layer: 10 });
  const p = project([c, b, a]);

  assert.equal(clipEnd(a), 5);
  assert.equal(projectDuration(p), 8);
  assert.equal(projectDuration(project([])), 0);

  assert.deepEqual(activeClips(p, 0).map((x) => x.name), ["a.mp4"]);
  assert.deepEqual(activeClips(p, 2).map((x) => x.name), ["a.mp4", "b.png"]);
  assert.deepEqual(activeClips(p, 5.5).map((x) => x.name), ["b.png"]);
  assert.deepEqual(activeClips(p, 6.01).map((x) => x.name), ["c"]);
  assert.deepEqual(activeClips(p, 8), [], "a clip ending exactly at time must be hidden");
});

test("SRT export orders captions by start and formats times precisely", () => {
  const late = makeClip("text", "late", "", {
    start: 3.5, duration: 2, text: textStyle("Second line", { animation: "fade" }),
  });
  const early = makeClip("text", "early", "", {
    start: 0.25, duration: 1.5, text: textStyle("First line"),
  });
  const empty = makeClip("text", "empty", "", { start: 0, duration: 1 });
  const srt = buildSrt(project([late, early, empty]));

  assert.match(srt, /^1\n00:00:00,250 --> 00:00:01,750\nFirst line\n/);
  assert.match(srt, /\n2\n00:00:03,500 --> 00:00:05,500\nSecond line\n/);
  assert.ok(!srt.includes("empty"), "captions without content must be skipped");
});

test("time formatting stays stable for sub-minute, multi-minute and negative input", () => {
  assert.equal(formatTime(0), "0:00.00");
  assert.equal(formatTime(5.5), "0:05.50");
  assert.equal(formatTime(65.5), "1:05.50");
  assert.equal(formatTime(-3), "0:00.00");
});

test("roadmap-only features are declared, not silently faked", () => {
  assert.ok(Array.isArray(ROADMAP_ONLY) && ROADMAP_ONLY.length >= 3);
  assert.ok(ROADMAP_ONLY.some((item) => /upscal/i.test(item)));
});
