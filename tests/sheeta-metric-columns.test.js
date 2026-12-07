import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const liveJs = readFileSync(new URL('../legacy/js/js__features__main-application.js', import.meta.url), 'utf8');
const publicJs = readFileSync(new URL('../public/legacy/js/js__features__main-application.js', import.meta.url), 'utf8');
const liveCss = readFileSync(new URL('../legacy/css/sheeta-scroll.css', import.meta.url), 'utf8');
const publicCss = readFileSync(new URL('../public/legacy/css/sheeta-scroll.css', import.meta.url), 'utf8');

// نفس دوال الشيتة بتتقيّم هنا لوحدها عشان الأرقام تتحاسب من غير المتصفح.
function metricSandbox(code = liveJs) {
  const start = code.indexOf('var SHEETA_METRIC_FIELDS_ = [');
  const end = code.indexOf('function sheetaPlanText_');
  assert.ok(start > 0 && end > start, 'metric helpers should exist in the sheet code');
  const block = code.slice(start, end);
  const band = code.match(/function sheetaBand_\(percentage\) \{[\s\S]*?\n\}/)[0];
  const ctx = { isFifthClass: (name) => typeof name === 'string' && name.indexOf('خامسة') === 0 };
  vm.createContext(ctx);
  vm.runInContext(`${band}\n${block}`, ctx);
  return ctx;
}

test('sheet header carries the six registration fields between نسبة الحضور and التصنيف', () => {
  const tableHtml = html.match(/<table class="analysis-table sheeta-table" id="sheetaTable">[\s\S]*?<\/thead>/)[0];
  const labels = [...tableHtml.matchAll(/<th(?:\s[^>]*)?>(.*?)<\/th>/g)].map((m) => m[1].trim());
  assert.equal(labels.length, 16, 'الشيتة لازم تبقى 16 عمود');
  const ctx = metricSandbox();
  const expected = JSON.parse(vm.runInContext('JSON.stringify(SHEETA_METRIC_FIELDS_.map(function (field) { return field.header; }))', ctx));
  assert.deepEqual(labels.slice(7, 13), expected, 'رؤوس الأعمدة الستة لازم تطابق ترتيب الخانات في الكود');
  assert.deepEqual(labels.slice(0, 7), ['الترتيب', 'اسم الطالب', 'الفصل', 'الدرجة', 'النسبة', 'الأيام المسجلة', 'نسبة الحضور']);
  assert.deepEqual(labels.slice(13), ['التصنيف', 'أسباب الضعف', 'الخطة'], 'الخطة تفضل آخر عمود');
  assert.match(tableHtml, /class="sheeta-metric-head"/);
});

test('field percentage is the average score out of ten, absences count as zero, empty days are skipped', () => {
  const ctx = metricSandbox();
  const run = (records, key) => JSON.parse(vm.runInContext(`JSON.stringify(sheetaMetricPercent_(${JSON.stringify(records)}, ${JSON.stringify(key)}))`, ctx));
  assert.deepEqual(run([{ newLesson: 7 }, { newLesson: 8 }, { newLesson: 9 }], 'newLesson'), { average: 8, days: 3, percentage: 80 });
  assert.deepEqual(run([{ recitation: 6 }, { recitation: null }, { recitation: '' }], 'recitation'), { average: 6, days: 1, percentage: 60 });
  assert.deepEqual(run([{ isAbsent: true }, { attendance: 10 }], 'attendance'), { average: 5, days: 2, percentage: 50 });
  assert.equal(run([{ newLesson: 10 }], 'homework'), null, 'الخانة الفاضية تظهر شرطة مش صفر');
});

test('fifth grade gets attendance, behaviour and recitation columns only', () => {
  const ctx = metricSandbox();
  const applies = (key, className) => vm.runInContext(`sheetaMetricApplies_(${JSON.stringify(key)}, ${JSON.stringify(className)})`, ctx);
  assert.equal(applies('newLesson', 'خامسة - أولاد'), false);
  assert.equal(applies('oldRevision', 'خامسة - بنات'), false);
  assert.equal(applies('homework', 'خامسة - أولاد'), false);
  ['attendance', 'behavior', 'recitation'].forEach((key) => assert.equal(applies(key, 'خامسة - أولاد'), true));
  ['newLesson', 'oldRevision', 'homework', 'attendance'].forEach((key) => assert.equal(applies(key, 'رابعة - بنات'), true));
});

test('weakness reasons still come out of the same percentages, lowest first, without homework', () => {
  const ctx = metricSandbox();
  const reasons = JSON.parse(vm.runInContext(`JSON.stringify(sheetaWeaknessReasons_([
    { newLesson: 9, oldRevision: 6, recitation: 4, attendance: 8, behavior: 5, homework: 1 },
    { newLesson: 8, oldRevision: 6, recitation: 5, attendance: 8, behavior: 6, homework: 1 }
  ], false, 'رابعة - أولاد'))`, ctx));
  assert.deepEqual(reasons, [
    { label: 'التلاوة', percentage: 45, order: 2 },
    { label: 'السلوك', percentage: 55, order: 4 },
    { label: 'الماضي', percentage: 60, order: 1 }
  ]);
});

test('sheet styles colour each field cell and never use :has()', () => {
  assert.equal(liveCss, publicCss, 'نسختا ستايل الشيتة لازم يفضلوا متطابقين');
  const withoutComments = liveCss.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(withoutComments, /:has\(/, ':has() بتكسر الشيتة على آيباد المستخدم القديم');
  ['green', 'yellow', 'red', 'empty'].forEach((band) => assert.match(liveCss, new RegExp(`#sheetaTable td\\.sheeta-metric-${band}`)));
  assert.match(liveCss, /#sheetaTable td\.sheeta-metric-green \{ background: #b7e4c7/);
  assert.match(liveCss, /#sheetaTable td\.sheeta-metric-yellow \{ background: #ffe08a/);
  assert.match(liveCss, /#sheetaTable td\.sheeta-metric-red \{ background: #ffc0b8/);
  // أعمدة الخانات لازم تبقى معرّفة في ستايل التابلت كمان
  const style1 = readFileSync(new URL('../legacy/css/style-1.css', import.meta.url), 'utf8');
  assert.match(style1, /#sheetaTable th:nth-child\(13\), #sheetaTable td:nth-child\(13\) \{ min-width: 76px; \}/);
  assert.doesNotMatch(style1, /\.table-responsive:has\(> #sheetaTable\)/);
});

test('both script copies render the metric cells from the same row data', () => {
  const render = (code) => code.slice(code.indexOf('function sheetaMetricCellHtml_'), code.indexOf('function renderSheetaTable()'));
  assert.equal(render(liveJs), render(publicJs));
  assert.match(liveJs, /metrics: metrics/);
  assert.match(liveJs, /metricCells = metricFields\.map/);
  assert.match(liveJs, /colspan="16"/);
});
