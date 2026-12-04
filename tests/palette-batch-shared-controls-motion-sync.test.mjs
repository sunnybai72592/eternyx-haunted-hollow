import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('1: EnhancedButton legacy variants use calm semantic surfaces and visible focus', () => {
  const c = read('src/components/ui/enhanced-button.tsx');
  assert.match(c, /border-primary\/60 bg-card text-primary hover:bg-muted/);
  assert.match(c, /border-primary\/40 bg-card text-primary hover:bg-muted/);
  assert.match(c, /focus-visible:ring-ring/);
  assert.doesNotMatch(c, /animate-(?:pulse|ping)|before:blur|shadow-primary|bg-gradient/);
});

test('2: EnhancedButton keeps its public variant and responsive size contracts', () => {
  const c = read('src/components/ui/enhanced-button.tsx');
  assert.match(c, /'cyber' \| 'neon' \| 'glitch' \| 'hologram'/);
  assert.match(c, /min-h-\[44px\] sm:min-h-\[48px\]/);
  assert.match(c, /\{\.\.\.props\}/);
});

test('3: CyberCard uses stable neutral surfaces and no decorative motion', () => {
  const c = read('src/components/ui/cyber-card.tsx');
  assert.match(c, /border bg-card text-card-foreground/);
  assert.match(c, /variant === 'default' \? 'border-border' : 'border-primary\/30'/);
  assert.match(c, /onClick && interactive && 'cursor-pointer hover:border-primary'/);
  assert.doesNotMatch(c, /animate-|backdrop-blur|hover:scale|bg-gradient/);
});

test('4: interactive CyberCards are keyboard accessible; passive cards stay passive', () => {
  const c = read('src/components/ui/cyber-card.tsx');
  assert.match(c, /role=\{onClick \? 'button' : undefined\}/);
  assert.match(c, /tabIndex=\{onClick \? 0 : undefined\}/);
  assert.ok(c.includes("event.key === 'Enter' || event.key === ' '"));
  assert.match(c, /focus-visible:ring-primary/);
});

test('5: blocked storage does not wipe the chosen palette or DOM event sync', () => {
  const c = read('src/lib/eternyxPalette.ts');
  assert.match(c, /document\.documentElement\.dataset\.eternyxPalette/);
  assert.match(c, /if \(saved !== null\) return normalizeEternyxPalette\(saved\)/);
  assert.match(c, /applyEternyxPalette\(next\)/);
  for (const swatch of ['cyan','violet','emerald','bronze','rose']) {
    assert.match(c, new RegExp("id: '" + swatch + "'"));
  }
});

test('6: home pillar card animations honor reduced motion while retaining keyboard actions', () => {
  const c = read('src/components/home/SectionCard.tsx');
  assert.match(c, /useReducedMotion/);
  assert.match(c, /initial=\{prefersReducedMotion \? false/);
  assert.match(c, /duration: prefersReducedMotion \? 0/);
  assert.match(c, /whileTap=\{prefersReducedMotion \? undefined/);
  assert.match(c, /role="link"/);
  assert.ok(c.includes("event.key === 'Enter' || event.key === ' '"));
});

test('auth lamp, global palette dock and semantic statuses stay intact', () => {
  assert.match(read('src/styles/lamp-auth.css'), /background: #020304;/);
  assert.doesNotMatch(read("src/App.tsx"), /EternyxPaletteDock/);
  assert.match(read("src/pages/Settings.tsx"), /<EternyxPaletteDock\s*\/>/);
  assert.match(read('tailwind.config.ts'), /--eternyx-color-hue/);
});
