import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const f of ['legacy/js/js__features__quick-registration.js', 'public/legacy/js/js__features__quick-registration.js']) {
  const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  test(f + ': the green info button is gone from Quick Registration', () => {
    assert.ok(!src.includes('class="quick-behavior-info-btn"'));
    assert.ok(!src.includes('onclick="qtoggleBehaviorReason()"'));
    assert.ok(!src.includes('quick-behavior-reason-panel" hidden'));
  });
  test(f + ': saved reasons are kept (hidden holder, null safe save)', () => {
    assert.ok(src.includes('<input id="quick-behavior-reason" type="hidden">'));
    assert.match(src, /behaviorReasonsText:absent\?'':String\(\(document\.getElementById\('quick-behavior-reason'\)\|\|\{\}\)\.value\|\|''\)\.trim\(\)/);
    assert.match(src, /var reason=document\.getElementById\('quick-behavior-reason'\);if\(reason\)reason\.value=r&&r\.behaviorReasonsText\|\|''/);
  });
}
