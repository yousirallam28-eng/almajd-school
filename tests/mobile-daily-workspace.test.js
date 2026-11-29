import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../legacy/css/mobile-daily-workspace.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('daily workspace phone stylesheet loads last and has a fallback copy', () => {
  const link = html.indexOf('legacy/css/mobile-daily-workspace.css');
  assert.ok(link > html.lastIndexOf('<script'));
  assert.equal(readFileSync(new URL('../public/legacy/css/mobile-daily-workspace.css', import.meta.url), 'utf8'), css);
});

test('every rule is inside the phone media query (desktop unchanged)', () => {
  assert.match(css, /^@media \(max-width: 520px\) \{/m);
  assert.ok(!/@media[^{]*min-width/.test(css));
  const outside = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media \(max-width: 520px\) \{[\s\S]*\n\}\s*$/, '').trim();
  assert.equal(outside, '');
});

test('touch targets stay at least 44px and inputs 16px+', () => {
  const h = [...css.matchAll(/min-height: (\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(h.length >= 5 && h.every((x) => x >= 44), String(h));
  const sizes = [...css.matchAll(/input,[^{]*select[^{]*\{[^}]*font-size: (\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 1 && sizes.every((x) => x >= 16), String(sizes));
});

test('new, past and recitation pages use the same field widths (topic fields are not full width)', () => {
  assert.ok(!/has\(#newTopicToday\)/.test(css));
  assert.ok(!/has\(#newTopicRecited\)/.test(css));
  assert.match(css, /has\(#behavior\)[^}]*grid-column: 1 \/ -1/);
});
