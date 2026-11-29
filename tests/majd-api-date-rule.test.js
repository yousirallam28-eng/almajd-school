import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { violatesDateRule, needsAdminProfile, todayInZone } from '../supabase/functions/majd-api/date_rule.js';

// 2026-11-29 22:30 UTC is already Mon 2026-11-30 00:30 in Cairo (UTC+2).
const NOW = Date.parse('2026-11-29T22:30:00Z');
const teacher = (profile = {}) => ({ id: 't', username: 't', username_norm: 't', account_type: 'staff', profile: { assignedClass: 'رابعة - أولاد', ...profile } });
const admin = { id: 'a', username: 'admin', username_norm: 'admin', account_type: 'staff', profile: {} };
const rec = (dateISO, extra = {}) => ({ className: 'رابعة - أولاد', dateISO, ...extra });
const check = (user, collection, data, adminProfile = null) => violatesDateRule({ user, collection, mergedData: data, adminProfile, nowMs: NOW });

test('today is computed in Cairo time, not UTC', () => {
  assert.equal(todayInZone(NOW, 'Africa/Cairo'), '2026-11-30');
  assert.equal(todayInZone(NOW, 'UTC'), '2026-11-29');
});

test('teacher may save today and may not save a past or future day', () => {
  assert.equal(check(teacher(), 'dailyRecords', rec('2026-11-30')), false);
  assert.equal(check(teacher(), 'dailyRecords', rec('2026-11-29')), true);
  assert.equal(check(teacher(), 'shariaGrades', rec('2026-12-05')), true);
});

test('admin and non-dated collections are never blocked', () => {
  assert.equal(check(admin, 'dailyRecords', rec('2026-01-01')), false);
  assert.equal(check(teacher(), 'notes', rec('2026-01-01')), false);
  assert.equal(check(teacher(), 'students', rec('2026-01-01')), false);
});

test('Quick Registration date permission on the teacher is honored', () => {
  assert.equal(check(teacher({ quickRegistrationDateEditAllowed: true }), 'dailyRecords', rec('2026-11-20')), false);
  assert.equal(check(teacher({ quickRegistrationDateEditAllowed: false }), 'dailyRecords', rec('2026-11-20')), true);
});

test('daily form per-class permission set on the admin account is honored', () => {
  const perms = { dailyDateEditPermissions: { 'رابعة - أولاد': true } };
  assert.equal(check(teacher(), 'dailyRecords', rec('2026-11-20'), perms), false);
  assert.equal(check(teacher(), 'dailyRecords', rec('2026-11-20', { className: 'رابعة - بنات' }), perms), true);
});

test('class managers (assignedClass الكل) are honored', () => {
  assert.equal(check(teacher({ assignedClass: 'الكل' }), 'dailyRecords', rec('2026-11-20')), false);
});

test('soft delete of an old record and records without a date are not blocked by this rule', () => {
  assert.equal(check(teacher(), 'dailyRecords', rec('2026-11-20', { _deleted: true })), false);
  assert.equal(check(teacher(), 'dailyRecords', { className: 'رابعة - أولاد' }), false);
});

test('admin profile is only fetched when it could change the answer', () => {
  assert.equal(needsAdminProfile(teacher(), 'dailyRecords', rec('2026-11-30'), NOW, 'Africa/Cairo'), false);
  assert.equal(needsAdminProfile(teacher(), 'dailyRecords', rec('2026-11-20'), NOW, 'Africa/Cairo'), true);
  assert.equal(needsAdminProfile(teacher({ quickRegistrationDateEditAllowed: true }), 'dailyRecords', rec('2026-11-20'), NOW, 'Africa/Cairo'), false);
  assert.equal(needsAdminProfile(admin, 'dailyRecords', rec('2026-11-20'), NOW, 'Africa/Cairo'), false);
});

test('edge function wires the rule behind a kill switch and the client keeps the user signed in on a refused save', () => {
  const idx = readFileSync(new URL('../supabase/functions/majd-api/index.ts', import.meta.url), 'utf8');
  assert.match(idx, /MAJD_ENFORCE_DATE_RULE/);
  assert.match(idx, /DATE_NOT_ALLOWED/);
  for (const f of ['legacy/js/inline-28.js', 'public/legacy/js/inline-28.js']) {
    const c = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(c, /payload\.error === 'UNAUTHORIZED'/);
    assert.doesNotMatch(c, /response\.status === 401 \|\| response\.status === 403\) err\.code/);
  }
});
