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
  assert.deepEqual(run([{ isAbsent: true }, { attendance: 10 }], 'attendance'), { average: 5, days: 2, percentage: 50 }, 'الحضور لوحده الغياب بيتحسب فيه صفر');
  assert.deepEqual(run([{ isAbsent: true, recitation: 2 }, { recitation: 8 }], 'recitation'), { average: 8, days: 1, percentage: 80 }, 'يوم الغياب ما بينزلش معدل التلاوة');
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

// نفس دالة صفوف الشيتة بتتقيّم لوحدها بستَبس بسيطة للدوال اللي براها.
function rowsSandbox() {
  const start = liveJs.indexOf('var SHEETA_METRIC_FIELDS_ = [');
  const end = liveJs.indexOf('function sheetaMetricCellHtml_');
  assert.ok(start > 0 && end > start, 'sheet row helpers should exist');
  const band = liveJs.match(/function sheetaBand_\(percentage\) \{[\s\S]*?\n\}/)[0];
  const ctx = {
    isFifthClass: (name) => typeof name === 'string' && name.indexOf('خامسة') === 0,
    getDailyMax: (name) => (typeof name === 'string' && name.indexOf('خامسة') === 0 ? 30 : 70),
    getDailyTotal: (r) => (r.attendance || 0) + (r.behavior || 0) + (r.newLesson || 0) + (r.oldRevision || 0) + (r.recitation || 0) + (r.homework || 0) + (r.tajweed || 0),
    studentsData: [],
    dailyRecords: []
  };
  vm.createContext(ctx);
  vm.runInContext(`${band}\n${liveJs.slice(start, end)}`, ctx);
  return ctx;
}

test('الدرجة على أيام الحضور ونسبة الحضور على مجموع الأيام', () => {
  const ctx = rowsSandbox();
  ctx.studentsData = [{ name: 'طالب', className: 'رابعة - أولاد' }];
  const present = (day) => ({ studentName: 'طالب', className: 'رابعة - أولاد', dateISO: day, attendance: 10, behavior: 10, newLesson: 10, oldRevision: 10, recitation: 10, homework: 10, tajweed: 10 });
  const absent = (day) => ({ studentName: 'طالب', className: 'رابعة - أولاد', dateISO: day, isAbsent: true, attendance: 0 });
  ctx.dailyRecords = [present('2026-12-01'), present('2026-12-02'), present('2026-12-03'), absent('2026-12-04'), absent('2026-12-05')];
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
  const rows = JSON.parse(vm.runInContext(`JSON.stringify(sheetaRows_(${JSON.stringify(days)}, ''))`, ctx));
  assert.equal(rows.length, 1);
  const row = rows[0];
  assert.equal(row.score, 210, 'درجات الأيام اللي حضرها بس');
  assert.equal(row.maximum, 210, 'المقام على أيام الحضور بس');
  assert.equal(row.percentage, 100, 'الغياب ما ينزّلش النسبة');
  assert.equal(row.presentDays, 3);
  assert.equal(row.recordedDays, 5);
  assert.equal(row.attendancePercentage, 60, 'نسبة الحضور = 3 من 5 أيام الفترة');
  assert.equal(row.band.key, 'green');
  assert.equal(row.metrics.recitation.percentage, 100, 'معدل الخانات على أيام الحضور');
});
