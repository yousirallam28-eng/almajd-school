// صلاحية «الرجوع بالتاريخ» في الرصد اليومي: المدرس لا يقرأ حساب المدير،
// فالصلاحية يجب أن تصل إليه من سجل مشترك (appControl/dailyDatePermissions).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const MAIN_FILES = ['../legacy/js/js__features__main-application.js', '../public/legacy/js/js__features__main-application.js'];
const BRIDGE_FILES = ['../legacy/js/inline-28.js', '../public/legacy/js/inline-28.js'];
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function loadPermissionScope(source, { teachersData = [], currentTeacher = null, shared = null } = {}) {
  const start = source.indexOf('function getDailyDateEditPermissions_()');
  const end = source.indexOf('function applyDailyDateEditPermission_()');
  assert.ok(start > 0 && end > start, 'permission helpers are present');
  const window = { __majdDailyDatePerms: shared };
  const context = vm.createContext({ teachersData, currentTeacher, window, Object, String, console });
  vm.runInContext(source.slice(start, end), context);
  return context;
}

const TEACHER = { username: 'شيخ تجربة', assignedClass: 'رابعة - بنات' };
const ADMIN = { username: 'admin', assignedClass: 'الكل' };

for (const file of MAIN_FILES) {
  const source = read(file);

  test(`${file}: a teacher sees the back-date bar when the shared permission allows the class`, () => {
    const scope = loadPermissionScope(source, { currentTeacher: TEACHER, shared: { 'رابعة - بنات': true } });
    assert.equal(scope.isDailyDateEditAllowedForClass_('رابعة - بنات'), true);
    assert.equal(scope.isDailyDateEditAllowedForClass_('ثالثة - بنات'), false);
  });

  test(`${file}: a teacher without any shared permission stays on today only`, () => {
    const scope = loadPermissionScope(source, { currentTeacher: TEACHER, shared: null });
    assert.equal(scope.isDailyDateEditAllowedForClass_('رابعة - بنات'), false);
  });

  test(`${file}: the admin record still wins and the admin keeps full access`, () => {
    const scope = loadPermissionScope(source, {
      currentTeacher: ADMIN,
      teachersData: [{ username: 'admin', dailyDateEditPermissions: { 'ثالثة - بنات': true } }],
      shared: { 'رابعة - بنات': true }
    });
    assert.deepEqual(
      { ...scope.getDailyDateEditPermissions_() },
      { 'ثالثة - بنات': true, 'رابعة - بنات': true }
    );
    assert.equal(scope.isDailyDateEditAllowedForClass_('أولى - أولاد'), true);
  });

  test(`${file}: saving a permission also writes the shared record every staff device can read`, () => {
    assert.match(source, /writeRecord\('appControl', 'dailyDatePermissions'/);
    assert.match(source, /function saveSharedDailyDatePermissions_\(/);
    assert.match(source, /function syncSharedDailyDatePermissions_\(/);
  });
}

for (const file of BRIDGE_FILES) {
  const source = read(file);

  test(`${file}: login loads the shared daily-date permissions for every staff user`, () => {
    assert.match(source, /async function loadSharedDailyDatePermissions\(\)/);
    assert.match(source, /collection: 'appControl', filters: \[\{ field: 'id', op: '==', value: 'dailyDatePermissions' \}\]/);
    assert.match(source, /w\.teachersData = map\.teachers[\s\S]{0,200}await loadSharedDailyDatePermissions\(\);/);
    assert.match(source, /w\.loadSharedDailyDatePermissions = loadSharedDailyDatePermissions;/);
  });
}

test('index.html serves the new app script and bridge so devices do not keep the old cached copies', () => {
  const html = read('../index.html');
  assert.match(html, /main-application\.js\?v=sheeta-fix-10/);
  assert.match(html, /inline-28\.js\?v=date-perms-1/);
});
