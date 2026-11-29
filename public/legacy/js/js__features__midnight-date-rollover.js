/* Keeps the daily date box on today's date (Cairo time, same clock the server uses).
   Without this, a page left open past midnight keeps yesterday's date and the server refuses the save. */
(function majdMidnightRollover(root){
  'use strict';
  var ZONE = 'Africa/Cairo';
  function cairoToday(nowMs){
    try{
      return new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs === undefined ? Date.now() : nowMs));
    }catch(e){
      var d = new Date(nowMs === undefined ? Date.now() : nowMs);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
  }
  // Decide what to do. Pure function, covered by tests.
  // lastDay: the day we last saw as "today". boxValue: current date box. busy: a student entry is open.
  function decide(lastDay, today, boxValue, busy){
    if (lastDay === today) return 'none';
    if (boxValue !== lastDay) return 'remember';   // user picked another day on purpose: leave it
    return busy ? 'ask' : 'roll';
  }
  root.MajdMidnight = { cairoToday: cairoToday, decide: decide };
  root.majdCairoToday = cairoToday;
  if (typeof document === 'undefined') return;

  var lastDay = cairoToday();
  function box(){ return document.getElementById('recordDate'); }
  function isBusy(){
    var ws = document.getElementById('daily-workspace');
    return !!(ws && ws.classList && ws.classList.contains('visible'));
  }
  function applyToday(today){
    var input = box();
    if (!input) return;
    input.value = today;
    try{
      if (typeof root.v10SetDailyDate === 'function') root.v10SetDailyDate(0);
      else if (typeof root.changeDailyRecordDate === 'function') root.changeDailyRecordDate(0);
    }catch(e){ console.warn('midnight rollover', e); }
    input.value = today;
  }
  function hideBanner(){ var b = document.getElementById('majd-midnight-banner'); if (b && b.parentNode) b.parentNode.removeChild(b); }
  function showBanner(today){
    if (document.getElementById('majd-midnight-banner')) return;
    var b = document.createElement('div');
    b.id = 'majd-midnight-banner';
    b.setAttribute('role', 'alert');
    b.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;background:#7c2d12;color:#fff;padding:12px;border-radius:12px;font-size:16px;text-align:center';
    var t = document.createElement('span');
    t.textContent = 'بدأ يوم جديد (' + today + '). احفظ رصد الطالب الحالي ثم اضغط تحديث التاريخ. ';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'تحديث التاريخ';
    btn.style.cssText = 'margin-inline-start:8px;padding:8px 14px;border-radius:8px;border:0;font-size:16px';
    btn.onclick = function(){ hideBanner(); applyToday(cairoToday()); lastDay = cairoToday(); };
    b.appendChild(t); b.appendChild(btn);
    document.body.appendChild(b);
  }
  function check(){
    var today = cairoToday();
    var input = box();
    var action = decide(lastDay, today, input ? input.value : '', isBusy());
    if (action === 'roll'){ applyToday(today); lastDay = today; hideBanner(); }
    else if (action === 'ask'){ showBanner(today); }
    else if (action === 'remember'){ lastDay = today; }
  }
  setInterval(check, 30000);
  document.addEventListener('visibilitychange', function(){ if (document.visibilityState === 'visible') check(); });
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
})(typeof window !== 'undefined' ? window : globalThis);
