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

test('exit is a smooth fade and zoom, reduced motion gets a short fade only', () => {
  const src = readFileSync(new URL('../legacy/js/inline-28.js', import.meta.url), 'utf8');
  assert.match(src, /\.ml-out\{opacity:0;transform:scale\(1\.04\);/);
  assert.match(src, /transition:opacity \.45s ease,transform \.45s ease/);
  assert.match(src, /prefers-reduced-motion:reduce\)\{#majd-loading-card-overlay\.ml-out\{transform:none/);
  assert.match(src, /leaving\.classList\.add\('ml-out'\)/);
});

test('refresh with a saved session: loader first, login screen stays hidden until the app is ready', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /html\.majd-restoring #login-screen,html\.majd-restoring #student-login-screen\{visibility:hidden!important\}/);
  assert.match(html, /majdSessionToken'\)&&g\('currentTeacher'\)/);
  const guardAt = html.indexOf('majd-restore-guard-js');
  assert.ok(guardAt > 0 && guardAt < html.indexOf('</head>'), 'guard runs in the head, before the first paint');
  for (const f of ['legacy/js/inline-28.js', 'public/legacy/js/inline-28.js']) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(src, /if \(restoring_\) showLoadingCard\(/, 'loader goes up at script start, not at window load');
    assert.match(src, /finally \{[\s\S]*?endRestoring_\(\);[\s\S]*?hideLoadingCard\(\);/, 'loader is hidden only after the app start-up finished');
    assert.ok(!/majdLoaderIn \.25s/.test(src.split('#majd-loading-card-overlay{')[1].split('}')[0]), 'no fade-in gap at the start');
  }
});

test('side menu (button, drawer, backdrop) is hidden while a loader is shown, also on refresh from first paint', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const cls of ['majd-restoring', 'majd-loading']) {
    for (const id of ['main-menu-handle', 'main-menu-drawer', 'menu-overlay']) {
      assert.ok(html.includes('html.' + cls + ' #' + id), cls + ' hides #' + id + ' in the head style');
    }
  }
  for (const f of ['legacy/js/inline-28.js', 'public/legacy/js/inline-28.js']) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(src, /classList\.add\('majd-loading'\)/);
    assert.match(src, /if \(!loadingCardOverlay\) \{ try \{ document\.documentElement\.classList\.remove\('majd-loading'\)/);
    assert.ok(!src.includes(':has(#majd-loading-card-overlay)'));
  }
});
