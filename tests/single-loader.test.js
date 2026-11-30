import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const f of ['legacy/js/inline-28.js', 'public/legacy/js/inline-28.js']) {
  const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  test(f + ': one loader overlay is used for login, cloud loading, saving and deleting', () => {
    assert.equal((src.match(/createElement\('div'\);\s*\n\s*overlay\.id = 'majd-loading-card-overlay'/g) || []).length, 1);
    assert.match(src, /if \(!loadingCardOverlay\) \{/);
  });
  test(f + ': login button no longer shows its own second loading text', () => {
    assert.ok(!/جاري التحقق\.\.\./.test(src));
  });
  test(f + ': the green status bar is not shown while the loader is up', () => {
    assert.match(src, /if \(!isError && loadingCardOverlay\)/);
  });
  test(f + ': back to back stages keep the loader on screen (grace period, no flicker)', () => {
    assert.match(src, /function scheduleRemoveLoadingCard\(\)/);
    assert.match(src, /setTimeout\(function \(\) \{[\s\S]*?removeLoadingCard\(\);[\s\S]*?\}, 250\)/);
    assert.match(src, /if \(loadingRemoveTimer\) \{ clearTimeout\(loadingRemoveTimer\)/);
  });
  test(f + ': respects reduced motion and shows the three login steps', () => {
    assert.match(src, /prefers-reduced-motion:reduce/);
    assert.match(src, /'التحقق من الدخول', 'تحميل البيانات', 'جاهز'/);
  });
}
test('both copies of inline-28.js are identical', () => {
  assert.equal(readFileSync(new URL('../legacy/js/inline-28.js', import.meta.url), 'utf8'), readFileSync(new URL('../public/legacy/js/inline-28.js', import.meta.url), 'utf8'));
});

test('loader sits above the floating menu button (same top z-index as the button)', () => {
  const src = readFileSync(new URL('../legacy/js/inline-28.js', import.meta.url), 'utf8');
  assert.match(src, /#majd-loading-card-overlay\{position:fixed;inset:0;z-index:2147483647;/);
  assert.ok(!src.includes(':has(#majd-loading-card-overlay)'));
});
