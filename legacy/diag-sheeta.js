/* تشخيص مؤقت للشيتة — بيشتغل بس لما الصفحة تتفتح بـ ?diag=1. بيتشال بعد التشخيص. */
(function () {
  var errs = [];
  var wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#000;color:#7CFC00;font:bold 15px/1.55 monospace;padding:10px 12px;direction:ltr;text-align:left;border-bottom:6px solid #ff00ff';
  var strip = document.createElement('div');
  strip.style.cssText = 'height:16px;margin-top:8px;background:repeating-linear-gradient(90deg,#ff00ff 0 24px,#00ffff 24px 48px);';
  var txt = document.createElement('div');
  txt.textContent = 'DIAG: starting...';
  wrap.appendChild(txt);
  wrap.appendChild(strip);
  function mount() { if (document.body) document.body.appendChild(wrap); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  window.addEventListener('error', function (e) {
    errs.push('ERR ' + (e.message || '') + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno);
    render();
  });
  window.addEventListener('unhandledrejection', function (e) {
    errs.push('REJ ' + String((e.reason && (e.reason.message || e.reason)) || ''));
    render();
  });
  function cell(r0, i) {
    if (!r0 || !r0.children[i]) return 'MISSING';
    var x = r0.children[i], cs = getComputedStyle(x), rc = x.getBoundingClientRect();
    var t = (x.innerText || '');
    return 'len=' + t.length + ' "' + t.slice(0, 26).replace(/\s+/g, ' ') + '" ' + cs.display + '/' + cs.visibility + ' x=' + Math.round(rc.x) + ' w=' + Math.round(rc.width) + ' h=' + Math.round(rc.height);
  }
  function render() {
    var t = document.getElementById('sheetaTable');
    var lines = [];
    if (!t) {
      lines.push('NO #sheetaTable IN DOM');
    } else {
      var tb = t.querySelector('tbody');
      var rows = tb ? tb.querySelectorAll('tr') : [];
      var r0 = rows[0];
      lines.push('ROWS = ' + rows.length);
      lines.push('C8 أسباب الضعف: ' + cell(r0, 8));
      lines.push('C9 الخطة: ' + cell(r0, 9));
      lines.push('cells/row=' + (r0 ? r0.children.length : 0) + ' tbodyH=' + (tb ? Math.round(tb.getBoundingClientRect().height) : -1) + ' tableW=' + Math.round(t.getBoundingClientRect().width));
      lines.push('C1 الاسم: ' + cell(r0, 1));
      lines.push('summary: ' + ((document.getElementById('sheetaSummary') || {}).innerText || '-').slice(0, 70).replace(/\s+/g, ' '));
    }
    lines.push('errors=' + errs.length + (errs.length ? ' :: ' + errs.slice(-2).join(' | ') : ''));
    lines.push('UA: ' + navigator.userAgent.slice(0, 100));
    txt.textContent = lines.join('\n');
  }
  setInterval(render, 1500);
  render();
})();
