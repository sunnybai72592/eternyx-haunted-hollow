import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const finder = read("src/components/home/HomeTaskFinder.tsx");
const resume = read("src/components/home/ContinueWork.tsx");
const home = read("src/components/home/SectionSelector.tsx");
const homeCss = read("src/styles/home-universe.css");

test("1: empty or irrelevant task searches show real fallback suggestions instead of relying on an absent top result", () => {
  assert.ok(finder.includes("findHomeTaskChoices(value, tools)"));
  assert.match(finder, /No matching tool found/);
  assert.ok(finder.includes('to="/explore"'));
  assert.ok(finder.includes("setChoices(found)"));
});

test("2: task search is keyboard and screen-reader navigable with announced result count", () => {
  for (const attr of ['type="search"', 'autoComplete="off"', 'aria-describedby="home-task-hint"', 'aria-controls="home-task-results"', 'aria-live="polite"', 'aria-atomic="true"', 'type="submit"']) assert.ok(finder.includes(attr), attr);
  assert.match(finder, /resultCount === 1 \? "tool" : "tools"/);
  assert.match(finder, /Results are suggestions, not executed tools/);
});

test("3: task entry is usable on small screens with an obvious focus and accessible tap target", () => {
  assert.match(finder, /flex flex-col gap-2.*sm:flex-row/);
  assert.match(finder, /min-h-1[12] min-w-0 flex-1/);
  assert.match(finder, /focus-visible:ring-2 focus-visible:ring-primary/);
  assert.match(finder, /disabled:cursor-not-allowed/);
  assert.match(finder, /maxLength=\{240\}/);
});

test("4: task suggestions and quick examples use semantic five-color palette tokens", () => {
  for (const token of ['bg-card', 'text-foreground', 'text-primary', 'text-primary-foreground', 'border-primary/40', 'border-border']) assert.ok(finder.includes(token), token);
  assert.doesNotMatch(finder, /(?:bg|text|border)-cyan-/);
  assert.match(finder, /examples\.map\(example/);
});

test("5: Continue Work resumes real local scratchpad data with keyboard focus", () => {
  assert.match(resume, /resumableNote\(localStorage\)/);
  assert.match(resume, /state=\{\{ resumeNote: note \}\}/);
  assert.match(resume, /focus-visible:ring-primary/);
  assert.match(resume, /focus-visible:ring-offset-background/);
  assert.match(resume, /text-muted-foreground/);
  assert.doesNotMatch(resume, /(?:bg|text|border)-cyan-/);
});

test("6: homepage ambient light and major CTAs follow the chosen palette", () => {
  for (const token of ['radial-gradient(circle at 35% 28%, hsl(var(--primary) / .12)', '.home-hero__primary { background: hsl(var(--primary)); color: hsl(var(--primary-foreground))', '.home-hero__primary:hover { background: hsl(var(--primary) / .88)', 'border-color: hsl(var(--accent) / .18)']) assert.ok(homeCss.includes(token), token);
  assert.doesNotMatch(home, /bg-cyan-200 px-6 font-bold/);
  assert.doesNotMatch(homeCss, /#[a-f0-9]{6}\b/i);
  assert.match(homeCss, /\.home-hero__actions a:hover \{ transform: translateY\(-2px\); \}/);
});

test("7: all six pillar icon accents inherit the user's swatch without duplicate mappings", () => {
  assert.match(homeCss, /\.home-pillar__icon \{[^}]*border: 1px solid hsl\(var\(--primary\) \/ \.18\)[^}]*color: hsl\(var\(--primary\)\)/);
  assert.doesNotMatch(home, /const accentClasses/);
  assert.match(home, /ecosystemPillars\.map/);
  assert.match(home, /pillar\.href/);
});

test("8: core experience remains: six pillars, live constellation, account signup and accessible search", () => {
  assert.match(home, /<UniverseMap \/>/);
  assert.match(home, /id="pillars"/);
  assert.ok(home.includes('isAuthenticated ? "/account" : "/auth?mode=signup"'));
  const colors = read("src/styles/eternyx-palettes.css");
  for (const p of ["cyan", "violet", "emerald", "bronze", "rose"]) assert.ok(colors.includes(":root[data-eternyx-palette='" + p + "']"));
});


test("9: TypeScript parser detects syntax errors in the homepage task finder", () => {
  const parsed = ts.createSourceFile(
    "HomeTaskFinder.tsx", finder, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX
  );
  assert.deepEqual(
    parsed.parseDiagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
    [],
    "Task finder must be syntactically valid before the production Vite build"
  );
});

test("10: the refined homepage preserves one main landmark, shared type tokens and public gateways", () => {
  assert.doesNotMatch(home, /<main\b/);
  const base = read("src/index.css");
  assert.match(base, /--eternyx-type-display/);
  assert.match(base, /--eternyx-type-h3/);
  assert.match(homeCss, /@media \(prefers-reduced-motion: reduce\)/);
  for (const route of ["/education", "/labs", "/services-hub"]) assert.ok(home.includes('route: "' + route + '"'));
  assert.doesNotMatch(home, /Foundation live/);
  assert.doesNotMatch(home, /blur-\[130px\]/);
});
