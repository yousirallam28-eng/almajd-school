/* Daily workspace, fifth year (boys and girls): only the recitation section is used.
   The green "new" and "old" timer buttons and grade-type buttons are hidden and recitation is selected.
   The recitation button and the recitation fields take the full width of the screen.
   Quick Registration with a fifth-year class shows the recitation field full width too.
   Data analysis already lists only recitation for fifth year (no change needed there).
   Other classes are left exactly as they were. Saved records are never touched. */
(function (w) {
  'use strict';
  var busy = false;
  var RECITATION_FIELD_IDS = ['recitation', 'recitationTopicToday', 'recitationPagesCount', 'recitationTopicRecited', 'recitationRecitationCount'];
  function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function isFifth() { return !!(document.body && document.body.classList.contains('fifth-selected')); }
  function isFifthName(cls) {
    if (typeof w.isFifthClass === 'function') { try { return !!w.isFifthClass(cls); } catch (e) {} }
    return String(cls || '').indexOf('خامسة') === 0;
  }
  function setWide(el, on) {
    if (!el) return;
    if (on) { el.style.gridColumn = '1 / -1'; el.setAttribute('data-fifth-wide', '1'); }
    else if (el.getAttribute('data-fifth-wide')) { el.style.gridColumn = ''; el.removeAttribute('data-fifth-wide'); }
  }
  function applyDaily(fifth) {
    all('.daily-type-btn[data-type="new"], .daily-type-btn[data-type="old"], .daily-grade-type-btn[data-grade-type="new"], .daily-grade-type-btn[data-grade-type="old"]').forEach(function (b) {
      if (fifth) { b.style.display = 'none'; b.setAttribute('data-fifth-hidden', '1'); }
      else if (b.getAttribute('data-fifth-hidden')) { b.style.display = ''; b.removeAttribute('data-fifth-hidden'); }
    });
    all('.daily-type-btn[data-type="recitation"], .daily-grade-type-btn[data-grade-type="recitation"]').forEach(function (b) { setWide(b, fifth); });
    RECITATION_FIELD_IDS.forEach(function (id) {
      var input = document.getElementById(id);
      var group = input && input.closest ? input.closest('.form-group') : null;
      if (group && group.closest('#daily-workspace')) setWide(group, fifth);
    });
    if (fifth) {
      var cur = (all('.daily-type-btn.active')[0] || {}).dataset;
      var g = (all('.daily-grade-type-btn.active')[0] || {}).dataset;
      /* Opening a student resets the page's timer type to "new" without touching the buttons,
         so check the page state too, not only the active button. */
      var timerWrong = (cur && cur.type && cur.type !== 'recitation') ||
        (typeof w.dailyTimerType !== 'undefined' && w.dailyTimerType !== 'recitation');
      var gradeWrong = (g && g.gradeType && g.gradeType !== 'recitation') ||
        (typeof w.dailySelectedGradeType !== 'undefined' && w.dailySelectedGradeType !== 'recitation');
      if (timerWrong && typeof w.selectDailyTimerType === 'function') {
        try { w.selectDailyTimerType('recitation'); } catch (e) {}
      } else if (gradeWrong && typeof w.selectDailyGradeType === 'function') {
        try { w.selectDailyGradeType('recitation'); } catch (e) {}
      }
    }
  }
  function applyQuick() {
    var sel = document.getElementById('quickClassSelect');
    var input = document.getElementById('quick-recitation');
    var group = input && input.closest ? input.closest('.form-group') : null;
    if (!group) return;
    setWide(group, !!(sel && isFifthName(sel.value)));
  }
  function apply() {
    if (busy || !document.body) return;
    busy = true;
    try {
      applyDaily(isFifth());
      applyQuick();
    } finally { busy = false; }
  }
  function start() {
    apply();
    try { new MutationObserver(apply).observe(document.body, { attributes: true, attributeFilter: ['class'] }); } catch (e) {}
    try {
      new MutationObserver(function () { if (isFifth()) apply(); }).observe(document.getElementById('daily-workspace') || document.body,
        { subtree: true, attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
    try {
      new MutationObserver(apply).observe(document.body, { subtree: true, childList: true });
    } catch (e) {}
    document.addEventListener('change', function () { setTimeout(apply, 0); setTimeout(apply, 300); }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
