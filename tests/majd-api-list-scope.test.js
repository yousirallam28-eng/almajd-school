import test from 'node:test';
import assert from 'node:assert/strict';
import { scopeOrClause, equalityPushdown } from '../supabase/functions/majd-api/list_scope.js';
import { canRead } from '../supabase/functions/majd-api/access.js';

const teacher = (extra = {}) => ({ id: 'u1', username: 'sara', username_norm: 'sara', account_type: 'staff', profile: { assignedClass: 'رابعة - بنات', ...extra } });

// Emulates the database: a row matches when any "field.eq.value" in the or() list equals the stored text.
function parseOr(clause) {
  // Split on commas that are outside double quotes, like PostgREST does.
  const parts = []; let cur = ''; let inQ = false;
  for (let i = 0; i < clause.length; i++) {
    const ch = clause[i];
    if (ch === '\\' && inQ) { cur += ch + clause[++i]; continue; }
    if (ch === '"') inQ = !inQ;
    if (ch === ',' && !inQ) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => {
    const m = p.match(/^data->>([A-Za-z_]+)\.eq\."((?:[^"\\]|\\.)*)"$/);
    assert.ok(m, 'clause part must parse: ' + p);
    return [m[1], m[2].replace(/\\(.)/g, '$1')];
  });
}
const dbMatches = (pairs, data) => pairs.some(([f, v]) => data[f] !== undefined && data[f] !== null && String(data[f]) === v);

test('or clause is a superset of what canRead allows (so nothing a teacher may read is lost)', () => {
  const u = teacher();
  const pairs = parseOr(scopeOrClause(u));
  const rows = [
    { className: 'رابعة - بنات' }, { className: 'رابعة - أولاد' }, { teacherName: 'sara', className: 'x' },
    { teacherId: 'u1' }, { studentName: 'sara' }, { class: 'رابعة - بنات' }, { assignedClass: 'رابعة - بنات' },
    { class_name: 'رابعة - بنات' }, { teacherName: 'other', teacherUsername: 'sara' }, {}, { className: 'y', studentId: 'u1' },
  ];
  for (const data of rows) {
    if (canRead(u, 'dailyRecords', { data })) assert.ok(dbMatches(pairs, data), JSON.stringify(data));
  }
});

test('narrowing actually excludes other classes', () => {
  const pairs = parseOr(scopeOrClause(teacher()));
  assert.equal(dbMatches(pairs, { className: 'رابعة - أولاد', teacherName: 'ali' }), false);
});

test('quotes and backslashes in names cannot break out of the clause', () => {
  const clause = scopeOrClause(teacher({ assignedClass: 'a",data->>x.eq.\\"b' }));
  const pairs = parseOr(clause);
  assert.equal(pairs.filter(([f]) => f === 'className')[0][1], 'a",data->>x.eq.\\"b');
  assert.ok(pairs.every(([f]) => ['className', 'assignedClass', 'class', 'class_name', 'teacherName', 'teacherUsername', 'teacherId', 'teacher', 'studentName', 'studentId', 'username'].includes(f)));
});

test('no class and no username gives no narrowing', () => {
  assert.equal(scopeOrClause({ profile: {} }), null);
});

test('only plain equality filters on simple fields are pushed down', () => {
  assert.deepEqual(equalityPushdown([
    { field: 'className', op: '==', value: 'أولى' },
    { field: 'dateISO', op: '==', value: '2026-11-29' },
    { field: 'a.b', op: '==', value: 'x' },
    { field: 'x', op: 'in', value: ['a'] },
    { field: 'x', op: '!=', value: 'a' },
    { field: 'e', op: '==', value: '' },
    { field: 'n', op: '==', value: 5 },
    { field: 'o', op: '==', value: { a: 1 } },
    { field: 'x;drop', op: '==', value: 'a' },
  ]), [['className', 'أولى'], ['dateISO', '2026-11-29'], ['n', '5']]);
  assert.deepEqual(equalityPushdown(undefined), []);
});
