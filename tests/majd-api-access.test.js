import test from 'node:test';
import assert from 'node:assert/strict';
import { admin, canUpsert, canWrite, canRead } from '../supabase/functions/majd-api/access.js';

const adminUser = { id: 'a1', username: 'admin', username_norm: 'admin', account_type: 'staff', profile: {} };
const t3a = { id: 't1', username: 'teacher3a', username_norm: 'teacher3a', account_type: 'staff', profile: { assignedClass: 'ثالثة - أولاد' } };
const t4g = { id: 't2', username: 'teacher4g', username_norm: 'teacher4g', account_type: 'staff', profile: { assignedClass: 'رابعة - بنات' } };

const own = { className: 'ثالثة - أولاد', teacherName: 'teacher3a', studentName: 's' };
const foreign = { className: 'رابعة - بنات', teacherName: 'teacher4g', studentName: 'x' };

test('teacher can create and update a record of their own class', () => {
  assert.equal(canUpsert(t3a, 'dailyRecords', null, own), true);
  assert.equal(canUpsert(t3a, 'dailyRecords', { data: own }, { ...own, attendance: 10 }), true);
});

test('teacher cannot take over another class record by sending own className', () => {
  const attack = { ...foreign, className: 'ثالثة - أولاد' };
  assert.equal(canWrite(t3a, 'dailyRecords', { data: attack }), true); // old behavior: new data alone passed
  assert.equal(canUpsert(t3a, 'dailyRecords', { data: foreign }, attack), false);
});

test('teacher cannot take over another class record by sending own teacherName', () => {
  const attack = { ...foreign, teacherName: 'teacher3a' };
  assert.equal(canUpsert(t3a, 'payments', { data: foreign }, attack), false);
  assert.equal(canUpsert(t3a, 'payments', { data: foreign }, { ...foreign, ...attack }), false);
});

test('merge of own fields into a foreign record is rejected', () => {
  const merged = { ...foreign, teacherName: 'teacher3a', className: 'ثالثة - أولاد' };
  assert.equal(canUpsert(t3a, 'notes', { data: foreign }, merged), false);
});

test('admin can still write anything', () => {
  assert.equal(admin(adminUser), true);
  assert.equal(canUpsert(adminUser, 'dailyRecords', { data: foreign }, { ...foreign, total: 70 }), true);
  assert.equal(canUpsert(adminUser, 'appControl', null, { id: 'current' }), true);
});

test('teacher still cannot write admin-only collections and reads stay scoped', () => {
  assert.equal(canUpsert(t3a, 'teachers', null, { username: 'x', teacherName: 'teacher3a' }), false);
  assert.equal(canRead(t3a, 'dailyRecords', { data: foreign }), false);
  assert.equal(canRead(t3a, 'dailyRecords', { data: own }), true);
});
