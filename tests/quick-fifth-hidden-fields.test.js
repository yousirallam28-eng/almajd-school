import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const files = ['legacy/js/js__features__quick-registration.js', 'public/legacy/js/js__features__quick-registration.js'];

for (const f of files) {
  const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  test(f + ': fifth year quick form shows only the five grade fields', () => {
    assert.match(src, /var FIFTH_QUICK_FIELDS=\['attendance','behavior','recitation','homework','tajweed'\];/);
  });
  test(f + ': hidden fields are not required and old values are kept on save', () => {
    assert.match(src, /var shownExtra=function\(key\)\{return FIFTH_QUICK_FIELDS\.indexOf\(key\)>=0;\}/);
    for (const key of ['recitationTopicToday', 'recitationPagesCount', 'recitationTopicRecited', 'recitationRecitationCount']) {
      assert.match(src, new RegExp("keep\\('" + key + "'"), key + ' keeps the stored value');
      assert.match(src, new RegExp("shownExtra\\('" + key + "'\\)"), key + ' is only validated when shown');
    }
  });
  test(f + ': total is unchanged (five grade fields only)', () => {
    assert.match(src, /\['attendance','behavior','recitation','homework','tajweed'\]\.reduce/);
  });
}

test('only the fifth-year classes are affected', () => {
  const src = readFileSync(new URL('../legacy/js/js__features__quick-registration.js', import.meta.url), 'utf8');
  assert.ok(src.includes("indexOf('خامسة')===0"));
  assert.ok(src.includes('if(qisFifthClass(cls))return qsaveFifthRegistration(forceAbsent);'));
});
