/* Daily workspace: the assigned portions (مقرر الجديد / الماضي / التلاوة اليوم والذي تم تسميعه) and their page counts stay pre-filled
   when the teacher opens the next student, until the teacher edits or clears them.
   Stored on this device only, per teacher + class, and only for the same Cairo day. Never overwrites a student's saved
   record or a value already typed for that student. */
(function (w) {
  'use strict';
  var FIELDS = ['newTopicToday', 'newPagesCount', 'newTopicRecited', 'oldTopicToday', 'oldPagesCount', 'oldTopicRecited', 'recitationTopicToday', 'recitationPagesCount', 'recitationTopicRecited'];
  var TYPE_OF = { newTopicToday: 'new', newPagesCount: 'new', newTopicRecited: 'new', oldTopicToday: 'old', oldPagesCount: 'old', oldTopicRecited: 'old', recitationTopicToday: 'recitation', recitationPagesCount: 'recitation', recitationTopicRecited: 'recitation' };
  var applying = false, timer = null;

  function today() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function el(id) { return document.getElementById(id); }
  function key() {
    var t = 'guest'; try { t = (w.currentTeacher && w.currentTeacher.username) || 'guest'; } catch (e) {}
    return 'majdStickyPortions:v1:' + encodeURIComponent(t) + ':' + encodeURIComponent((el('classSelect') || {}).value || '');
  }
  function load() {
    try {
      var o = JSON.parse(w.localStorage.getItem(key()) || 'null');
      if (o && o.date === today() && o.v) return o.v;
    } catch (e) {}
    return {};
  }
  function store(v) { try { w.localStorage.setItem(key(), JSON.stringify({ date: today(), v: v })); } catch (e) {} }

  function onUserInput(id) {
    return function (ev) {
      if (applying || !ev.isTrusted) return; /* only the teacher's own typing changes what is remembered */
      var v = load(), val = String((el(id) || {}).value || '').trim();
      if (val) v[id] = val; else delete v[id];
      store(v);
    };
  }

  function apply() {
    var v = load(); if (!Object.keys(v).length) return;
    var rec = null; try { rec = typeof w.hasDailyRecordForSelectedStudent_ === 'function' ? w.hasDailyRecordForSelectedStudent_() : null; } catch (e) {}
    applying = true;
    try {
      FIELDS.forEach(function (id) {
        var e = el(id); if (!e || !v[id] || String(e.value || '').trim() !== '') return;
        if (rec && rec._dailyTypeSaved && rec._dailyTypeSaved[TYPE_OF[id]]) return; /* that part is already saved for this student */
        e.value = v[id];
        e.dispatchEvent(new Event('input', { bubbles: true }));
      });
    } finally { applying = false; }
  }
  function later() { clearTimeout(timer); timer = setTimeout(apply, 350); }

  function init() {
    var st = el('studentNameSelect'); if (!st || st.dataset.stickyBound === '1') return;
    st.dataset.stickyBound = '1';
    st.addEventListener('change', later);
    var ds = el('recordDate'); if (ds) ds.addEventListener('change', later);
    FIELDS.forEach(function (id) { var e = el(id); if (e) { e.addEventListener('input', onUserInput(id)); e.addEventListener('change', onUserInput(id)); } });
    var base = w.renderDailyTimer;
    if (typeof base === 'function') w.renderDailyTimer = function () { var r = base.apply(this, arguments); later(); return r; };
  }
  w.MajdStickyPortions = { init: init, apply: apply };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window);
