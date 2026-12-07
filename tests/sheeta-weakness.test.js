import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../legacy/js/js__features__main-application.js', import.meta.url), 'utf8');
const helpersStart = source.indexOf('var SHEETA_METRIC_FIELDS_ = [');
const helpersEnd = source.indexOf('function sheetaPlanText_');
assert.ok(helpersStart > 0 && helpersEnd > helpersStart, 'sheet metric helpers should exist');
const band = source.match(/function sheetaBand_\(percentage\) \{[\s\S]*?\n\}/)[0];
const ctx = { isFifthClass: (name) => typeof name === 'string' && name.indexOf('خامسة') === 0 };
vm.createContext(ctx);
vm.runInContext(`${band}\n${source.slice(helpersStart, helpersEnd)}`, ctx);
const getReasons = (records, includeAll, className) => JSON.parse(vm.runInContext(
  `JSON.stringify(sheetaWeaknessReasons_(${JSON.stringify(records)}, ${!!includeAll}, ${JSON.stringify(className || '')}))`, ctx));

test('returns up to three weakest metrics below 70 percent, ordered from lowest', () => {
  const records = [
    { newLesson: 9, oldRevision: 6, recitation: 4, attendance: 8, behavior: 5 },
    { newLesson: 8, oldRevision: 6, recitation: 5, attendance: 8, behavior: 6 }
  ];
  assert.deepEqual(getReasons(records), [
    { label: 'التلاوة', percentage: 45, order: 2 },
    { label: 'السلوك', percentage: 55, order: 4 },
    { label: 'الماضي', percentage: 60, order: 1 }
  ]);
});

test('uses actual recorded fields only and handles absences as zero attendance', () => {
  assert.deepEqual(getReasons([{ isAbsent: true }, { attendance: 10, behavior: 7 }]), [
    { label: 'الحضور', percentage: 50, order: 3 }
  ]);
});

test('does not flag scores at or above 70 percent', () => {
  assert.deepEqual(getReasons([{ newLesson: 7, oldRevision: 10, recitation: 8, attendance: 7, behavior: 9 }]), []);
});
