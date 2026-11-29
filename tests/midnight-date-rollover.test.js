import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../legacy/js/js__features__midnight-date-rollover.js', import.meta.url), 'utf8');
const sandbox = {};
vm.runInNewContext(src, sandbox, { filename: 'rollover.js' });
const { cairoToday, decide } = sandbox.MajdMidnight;

test('Cairo day flips at 00:00 Cairo, not at UTC midnight', () => {
  assert.equal(cairoToday(Date.parse('2026-11-29T21:59:59Z')), '2026-11-29');
  assert.equal(cairoToday(Date.parse('2026-11-29T22:00:00Z')), '2026-11-30');
  assert.equal(cairoToday(Date.parse('2026-11-30T00:30:00Z')), '2026-11-30');
});

test('same day: nothing to do', () => {
  assert.equal(decide('2026-11-30', '2026-11-30', '2026-11-30', false), 'none');
});

test('new day and the box still shows yesterday: roll it forward', () => {
  assert.equal(decide('2026-11-29', '2026-11-30', '2026-11-29', false), 'roll');
});

test('new day but a student entry is open: ask, do not wipe the entry', () => {
  assert.equal(decide('2026-11-29', '2026-11-30', '2026-11-29', true), 'ask');
});

test('user chose another day on purpose: leave the box alone', () => {
  assert.equal(decide('2026-11-29', '2026-11-30', '2026-11-20', false), 'remember');
});

test('script is wired into index.html before the main app script, and fallback copy exists', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const a = html.indexOf('js__features__midnight-date-rollover.js');
  const b = html.indexOf('js__features__main-application.js');
  assert.ok(a > 0 && b > 0 && a < b);
  assert.equal(readFileSync(new URL('../public/legacy/js/js__features__midnight-date-rollover.js', import.meta.url), 'utf8'), src);
});
