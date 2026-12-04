import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const app = read("src/App.tsx");
const atmosphere = read("src/components/auth/AuthAtmosphere.tsx");
const settings = read("src/pages/Settings.tsx");
const palette = read("src/lib/eternyxPalette.ts");
const dock = read("src/components/EternyxPaletteDock.tsx");
const styles = read("src/styles/eternyx-palettes.css");
const lighting = read("src/styles/lamp-auth.css");

test("all five original auth swatches are now shared across the entire site", () => {
  for (const value of ["cyan", "violet", "emerald", "bronze", "rose"]) {
    assert.match(palette, new RegExp("id: '" + value + "'"));
    assert.match(styles, new RegExp("data-eternyx-palette='" + value + "'"));
  }
  assert.match(dock, /ETERNYX_PALETTES\.map/);
  assert.match(dock, /aria-pressed=\{palette === item\.id\}/);
  assert.match(dock, /aria-label=\{item\.name\}/);
});

test("the palette choice survives refresh and updates across tabs", () => {
  assert.match(palette, /eternyx-auth-palette/);
  assert.match(palette, /localStorage\.setItem/);
  assert.match(palette, /localStorage\.getItem/);
  assert.match(palette, /window\.addEventListener\('storage'/);
  assert.match(palette, /window\.dispatchEvent\(new CustomEvent/);
  assert.match(palette, /document\.documentElement\.dataset\.eternyxPalette/);
  assert.match(palette, /catch \{/); // works when storage is blocked
});

test("palette controls live only in protected account personalization, with global sync intact", () => {
  assert.doesNotMatch(atmosphere, /EternyxPaletteDock/);
  assert.doesNotMatch(app, /EternyxPaletteDock/);
  assert.match(settings, /id="themes" aria-labelledby="settings-themes-heading"/);
  assert.match(settings, /<EternyxPaletteDock\s*\/>/);
  assert.match(app, /path="\/settings" element=\{<RequireAuth><Settings \/><\/RequireAuth>\}/);
  assert.match(app, /useEternyxPalette\(\)/);
  assert.match(atmosphere, /const \{ palette \} = useEternyxPalette\(\)/);
  const toolbar = styles.match(/\.eternyx-page-toolbar\s*\{([^}]*)\}/)?.[1];
  assert.ok(toolbar);
  assert.match(toolbar, /display: flex/);
  assert.match(toolbar, /flex-wrap: wrap/);
  assert.doesNotMatch(toolbar, /position:\s*fixed/);
  assert.match(styles, /min-width: 44px; min-height: 44px/);
  assert.match(app, /useAccountThemePreference\(\)/);
  assert.match(app, /applyAccountTheme\(theme\)/);
});

test("semantic design-system accents change globally without suppressing account themes", () => {
  for (const value of ["--primary", "--accent", "--ring", "--cyber-cyan", "--gradient-cyber"]) {
    assert.ok(styles.includes(value), value);
  }
  assert.match(styles, /data-eter-theme='matrix'/);
  assert.match(styles, /data-eter-theme='dark'/);
});

test("lamp-off is actually near-black; lamp-on illuminates while preserving accessible actions", () => {
  assert.match(lighting, /\.lamp-auth-page\[data-light='off'\]\s*\{\s*background:\s*#020304/);
  assert.match(lighting, /\.lamp-auth-page\[data-light='on'\]\s*\{\s*background:/);
  assert.match(lighting, /\.lamp-auth-page\[data-light='on'\] \.lamp-auth-form/);
  assert.match(lighting, /focus-visible/);
  assert.match(lighting, /prefers-reduced-motion: reduce/);
  assert.match(atmosphere, /setOn\(next\)/);
});

test("the entire right-side form dims when the lamp is off and brightens when on", () => {
  assert.ok(atmosphere.includes('<section className="lamp-auth-form" aria-label="Your account">'));
  const off = lighting.match(/\.lamp-auth-page\[data-light='off'\] \.lamp-auth-form\s*\{([^}]*)\}/)?.[1];
  const on = lighting.match(/\.lamp-auth-page\[data-light='on'\] \.lamp-auth-form\s*\{([^}]*)\}/)?.[1];
  assert.ok(off, 'the off-state must style the entire form');
  assert.ok(on, 'the on-state must style the entire form');
  assert.match(off, /opacity:\s*\.48\s*;/);
  assert.match(off, /filter:\s*brightness\(\.54\) saturate\(\.55\)/);
  assert.match(on, /opacity:\s*1\s*;/);
  assert.match(on, /filter:\s*brightness\(1\.08\) saturate\(1\.08\)/);
  assert.ok(lighting.includes(".lamp-auth-page[data-light='off'] .lamp-auth-form:focus-within"));
  assert.ok(lighting.includes('transition: opacity .7s ease, filter .7s ease'));
});
