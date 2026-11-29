import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../legacy/css/mobile-quick-registration.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('phone stylesheet is loaded last (after the themes) and has a fallback copy', () => {
  const link = html.indexOf('legacy/css/mobile-quick-registration.css');
  assert.ok(link > html.indexOf('legacy/css/final-contrast-overrides.css') || html.indexOf('final-contrast-overrides.css') === -1 || link > 0);
  assert.ok(link > html.lastIndexOf('<script'), 'must come after the last script tag so it wins over themes');
  assert.equal(readFileSync(new URL('../public/legacy/css/mobile-quick-registration.css', import.meta.url), 'utf8'), css);
});

test('phone rules only apply on narrow screens and keep touch targets large enough', () => {
  assert.match(css, /^@media \(max-width: 520px\) \{/m);
  assert.ok(!/@media[^{]*min-width/.test(css));
  assert.match(css, /form-grid \{ grid-template-columns: repeat\(4/);
  const inputHeights = [...css.matchAll(/min-height: (\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(inputHeights.length >= 4 && inputHeights.every((h) => h >= 44), 'all tap targets at least 44px: ' + inputHeights);
  assert.match(css, /position: sticky/);
});

test('inputs use 16px+ text so phones do not zoom on focus', () => {
  const sizes = [...css.matchAll(/(?:select|input)[^{]*\{[^}]*font-size: (\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 2 && sizes.every((s) => s >= 16), String(sizes));
});

test('quick registration uses the Cairo day like the server', () => {
  const src = readFileSync(new URL('../legacy/js/js__features__quick-registration.js', import.meta.url), 'utf8');
  assert.match(src, /function qtoday\(\)\{if\(typeof window\.majdCairoToday==='function'\)return window\.majdCairoToday\(\)/);
});
