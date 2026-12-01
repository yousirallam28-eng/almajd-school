/* Daily workspace: recitation time is picked with three scroll wheels (hours / minutes / seconds).
   The three number inputs stay in the page (hidden) and remain the single source of the value, so saving,
   validation, the "time required" rule and the big display keep working exactly as before (value in seconds). */
(function (w) {
  'use strict';
  var ITEM = 44, VISIBLE = 3;
  var CSS = [
    '.dtw{display:flex;justify-content:center;gap:10px;direction:ltr;margin:8px auto 4px;max-width:430px}',
    '.dtw-col{flex:1;min-width:0;text-align:center}',
    '.dtw-label{font-size:.82em;font-weight:800;color:var(--text-muted,#5b6b66);margin-bottom:5px}',
    '.dtw-box{position:relative;height:' + ITEM * VISIBLE + 'px;border-radius:14px;overflow:hidden;background:#fff;border:1px solid rgba(15,61,51,.2)}',
    '.dtw-box:after{content:"";position:absolute;left:0;right:0;top:' + ITEM + 'px;height:' + ITEM + 'px;border-top:2px solid #C7A24A;border-bottom:2px solid #C7A24A;background:rgba(199,162,74,.1);pointer-events:none}',
    '.dtw-box:before{content:"";position:absolute;inset:0;z-index:1;pointer-events:none;background:linear-gradient(#fff 0,rgba(255,255,255,0) 32%,rgba(255,255,255,0) 68%,#fff 100%)}',
    '.dtw-wheel{height:100%;overflow-y:scroll;scroll-snap-type:y mandatory;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:none;padding:' + ITEM + 'px 0;box-sizing:border-box;outline:none}',
    '.dtw-wheel::-webkit-scrollbar{display:none}',
    '.dtw-item{height:' + ITEM + 'px;line-height:' + ITEM + 'px;scroll-snap-align:center;font-size:20px;font-weight:700;color:#98aca5;user-select:none;-webkit-user-select:none;cursor:pointer}',
    '.dtw-item.sel{color:#0F3D33;font-size:26px;font-weight:900}',
    '.dtw.dtw-invalid .dtw-box{border-color:#c95b52}',
    '.daily-manual-time-fields.has-wheels{display:none!important}',
    '@media (prefers-reduced-motion:reduce){.dtw-wheel{scroll-behavior:auto}}'
  ].join('');
  var wheels = [];
  var syncing = false;
  var lastUser = 0;
  var retry = null;
  /* Context = which timer (new/old/recitation) of which student the wheels are showing. It changes on every type or student switch.
     A scroll may change a time only if the sheikh's own gesture started in the current context; a wheel still gliding from the
     previous timer must never write its position into the timer that was just opened. */
  var ctx = 0, userCtx = -1;
  var actx = null, lastTick = 0;

  /* soft alarm-picker tick, generated with WebAudio (no files). Audio is unlocked only by the user's own touch; nothing plays at load. */
  function unlockAudio() {
    try {
      var AC = w.AudioContext || w.webkitAudioContext; if (!AC) return;
      if (!actx) actx = new AC();
      if (actx.state === 'suspended') actx.resume();
    } catch (e) {}
  }
  function tick() {
    try {
      if (!actx || actx.state !== 'running') return;
      var now = actx.currentTime, t = Date.now();
      if (t - lastTick < 22) return; lastTick = t;
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(1500, now); o.frequency.exponentialRampToValueAtTime(700, now + 0.022);
      g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.06, now + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
      o.connect(g); g.connect(actx.destination); o.start(now); o.stop(now + 0.035);
    } catch (e) {}
  }
  /* quick animated scroll for taps / arrow keys (native smooth scroll is slow) */
  function fastScroll(el, to) {
    var from = el.scrollTop, dur = 140, t0 = null, myCtx = ctx;
    if (w.matchMedia && w.matchMedia('(prefers-reduced-motion:reduce)').matches) { el.scrollTop = to; return; }
    el.style.scrollSnapType = 'none';
    function step(ts) {
      if (myCtx !== ctx) { el.style.scrollSnapType = ''; return; }
      if (t0 === null) t0 = ts;
      var k = Math.min(1, (ts - t0) / dur); k = 1 - Math.pow(1 - k, 3);
      el.scrollTop = from + (to - from) * k;
      if (k < 1) w.requestAnimationFrame(step); else el.style.scrollSnapType = '';
    }
    w.requestAnimationFrame(step);
  }

  function pad(n) { return String(n).length < 2 ? '0' + n : String(n); }

  function buildWheel(max, label, inputId) {
    var col = document.createElement('div'); col.className = 'dtw-col';
    var lab = document.createElement('div'); lab.className = 'dtw-label'; lab.textContent = label;
    var box = document.createElement('div'); box.className = 'dtw-box';
    var wheel = document.createElement('div'); wheel.className = 'dtw-wheel'; wheel.setAttribute('role', 'listbox'); wheel.setAttribute('aria-label', label); wheel.tabIndex = 0;
    var html = '';
    for (var i = 0; i <= max; i++) html += '<div class="dtw-item" role="option" data-v="' + i + '">' + pad(i) + '</div>';
    wheel.innerHTML = html;
    box.appendChild(wheel); col.appendChild(lab); col.appendChild(box);
    var obj = { max: max, el: wheel, col: col, input: document.getElementById(inputId), idx: 0 };
    wheel.addEventListener('scroll', function () {
      if (syncing) return;
      if (userCtx !== ctx) return; /* not driven by the sheikh in this timer: ignore (momentum or snap from the previous timer) */
      lastUser = Date.now();
      var i = Math.max(0, Math.min(max, Math.round(wheel.scrollTop / ITEM)));
      if (i !== obj.idx) { mark(obj, i); commit(); tick(); }
    }, { passive: true });
    ['touchstart', 'pointerdown', 'mousedown', 'wheel', 'keydown'].forEach(function (ev) { wheel.addEventListener(ev, function () { userCtx = ctx; }, { passive: true, capture: true }); });
    ['touchstart', 'pointerdown', 'mousedown'].forEach(function (ev) { wheel.addEventListener(ev, unlockAudio, { passive: true }); });
    wheel.addEventListener('click', function (e) {
      var t = e.target; if (!t || !t.classList || !t.classList.contains('dtw-item')) return;
      unlockAudio(); fastScroll(wheel, Number(t.getAttribute('data-v')) * ITEM);
    });
    wheel.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowDown' ? 1 : (e.key === 'ArrowUp' ? -1 : 0); if (!d) return;
      e.preventDefault(); unlockAudio(); fastScroll(wheel, Math.max(0, Math.min(max, obj.idx + d)) * ITEM);
    });
    return obj;
  }

  function mark(obj, i) {
    var items = obj.el.children;
    if (items[obj.idx]) items[obj.idx].classList.remove('sel');
    obj.idx = i;
    if (items[i]) items[i].classList.add('sel');
  }

  function commit() {
    wheels.forEach(function (o) { if (o.input) o.input.value = String(o.idx); });
    if (typeof w.updateDailyManualTime === 'function') w.updateDailyManualTime();
  }

  /* read the three inputs (set by the app when a student, date or type changes) and move the wheels to match */
  function syncFromInputs() {
    if (!wheels.length) return;
    if (Date.now() - lastUser < 150) { /* never fight the user's own scrolling: try again right after it stops */
      if (!retry) retry = setTimeout(function () { retry = null; syncFromInputs(); }, 200);
      return;
    }
    syncing = true;
    wheels.forEach(function (o) {
      var v = Math.max(0, Math.min(o.max, parseInt(o.input && o.input.value, 10) || 0));
      mark(o, v);
      if (Math.abs(o.el.scrollTop - v * ITEM) > 1) o.el.scrollTop = v * ITEM;
    });
    setTimeout(function () { syncing = false; }, 60);
  }

  function init() {
    var fields = document.querySelector('.daily-manual-time-fields');
    var h = document.getElementById('dailyTimeHours'), m = document.getElementById('dailyTimeMinutes'), s = document.getElementById('dailyTimeSeconds');
    if (!fields || !h || !m || !s || document.getElementById('dailyTimeWheels')) return;
    if (!document.getElementById('dailyTimeWheelsStyle')) {
      var st = document.createElement('style'); st.id = 'dailyTimeWheelsStyle'; st.textContent = CSS; document.head.appendChild(st);
    }
    var root = document.createElement('div'); root.className = 'dtw'; root.id = 'dailyTimeWheels'; root.setAttribute('dir', 'ltr');
    wheels = [buildWheel(99, 'ساعات', 'dailyTimeHours'), buildWheel(59, 'دقايق', 'dailyTimeMinutes'), buildWheel(59, 'ثواني', 'dailyTimeSeconds')];
    wheels.forEach(function (o) { root.appendChild(o.col); });
    fields.classList.add('has-wheels');
    fields.parentNode.insertBefore(root, fields);
    var note = fields.parentNode.querySelector('.daily-score-note');
    if (note) note.textContent = 'حرّك العجلات لاختيار وقت التسميع (ساعات / دقايق / ثواني)، ثم احفظ الدرجة.';
    /* keep the wheels in step with the app: wrap the app's own refresh function */
    var baseRender = w.renderDailyTimer;
    if (typeof baseRender === 'function') {
      w.renderDailyTimer = function () { var r = baseRender.apply(this, arguments); syncFromInputs(); return r; };
    }
    /* a timer or student switch starts a new context: drop any pending momentum and show the new timer's own value at once */
    ['selectDailyTimerType', 'showDailyStudentWorkspace'].forEach(function (name) {
      var base = w[name];
      if (typeof base !== 'function') return;
      w[name] = function () {
        ctx++; lastUser = 0;
        if (retry) { clearTimeout(retry); retry = null; }
        return base.apply(this, arguments);
      };
    });
    /* invalid state (should not happen with wheels) mirrors the inputs */
    syncFromInputs();
  }

  w.MajdDailyTimeWheels = { init: init, sync: syncFromInputs };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window);
