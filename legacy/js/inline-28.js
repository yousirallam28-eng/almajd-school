/* Supabase bridge for Majd site. Publishable key only; privileged credentials stay in the Edge Function. */
(function (w) {
  'use strict';
  var PROJECT_URL = 'https://ixjfhkoozjuoswohqqcr.supabase.co';
  var PUBLISHABLE_KEY = 'sb_publishable_W5nl_C3m-kNip4eDNBpUKw_aGFuNPke';
  var EDGE_URL = PROJECT_URL + '/functions/v1/majd-api';
  var PUBLIC_EDGE_URL = PROJECT_URL + '/functions/v1/majd-public';
  var BOOKS_URL = PROJECT_URL + '/functions/v1/majd-books';
  function keepLoginEnabled_() {
    var checkbox = document.getElementById('keepLogin');
    return !checkbox || checkbox.checked;
  }
  function readSessionToken_() {
    try {
      return localStorage.getItem('majdSessionToken') || sessionStorage.getItem('majdSessionToken') || '';
    } catch (_) { return ''; }
  }
  function storeSessionToken_(token) {
    try {
      sessionStorage.setItem('majdSessionToken', token || '');
      if (keepLoginEnabled_()) localStorage.setItem('majdSessionToken', token || '');
      else localStorage.removeItem('majdSessionToken');
    } catch (_) { }
  }
  function clearSessionToken_() {
    try { sessionStorage.removeItem('majdSessionToken'); } catch (_) { }
    try { localStorage.removeItem('majdSessionToken'); } catch (_) { }
  }
  var sessionToken = readSessionToken_();
  var loadGeneration = 0;
  var saveToastTimer = null;
  var REQUEST_TIMEOUT_MS = 20000;
  var lastConnectionError = null;
  var quota = { reads: 0, writes: 0, deletes: 0, date: new Date().toISOString().slice(0, 10) };
  var accountCollections = { teachers: true };

  async function request(op, fields, token) {
    if (fields && /^wafdeen/i.test(String(fields.collection || ''))) throw new Error('WAFDEEN_APP_ONLY');
    var isMutation = ['upsert', 'delete', 'bulkUpsert', 'importBatch', 'changePassword'].includes(String(op));
    var data = fields && fields.data ? fields.data : {};
    var deletedFlag = data && data._deleted;
    var isDelete = op === 'delete' || (op === 'upsert' && (deletedFlag === true || deletedFlag === 1 || ['true','1','yes'].includes(String(deletedFlag || '').trim().toLowerCase())));
    if (isMutation) beginLoadingOperation(isDelete ? 'جارٍ حذف البيانات...' : 'جارٍ حفظ البيانات...');
    try {
      var headers = { 'Content-Type': 'application/json', 'apikey': PUBLISHABLE_KEY };
      var t = token === undefined ? sessionToken : token;
      if (t) headers.Authorization = 'Bearer ' + t;
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timeout = controller ? setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS) : null;
      var response;
      try {
        response = await fetch(EDGE_URL, { method: 'POST', headers: headers, body: JSON.stringify(Object.assign({ op: op }, fields || {})), signal: controller ? controller.signal : undefined });
      } catch (networkError) {
        var networkMessage = networkError && networkError.name === 'AbortError' ? 'انتهت مهلة الاتصال بقاعدة البيانات.' : 'تعذر الاتصال بقاعدة البيانات. تحقق من الإنترنت وحاول مرة أخرى.';
        var connectionError = new Error(networkMessage);
        connectionError.code = networkError && networkError.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR';
        lastConnectionError = connectionError;
        timeout && clearTimeout(timeout);
        throw connectionError;
      }
      var payload = {};
      var bodyError = null;
      try { payload = await response.json(); } catch (readError) {
        if (controller && controller.signal.aborted) {
          bodyError = new Error('انتهت مهلة الاتصال بقاعدة البيانات.');
          bodyError.code = 'TIMEOUT';
          lastConnectionError = bodyError;
        }
      }
      if (timeout) clearTimeout(timeout);
      if (bodyError && controller && controller.signal.aborted) throw bodyError;
      if (!response.ok) {
        var err = new Error(payload.error || ('HTTP_' + response.status));
        err.status = response.status;
        // Only a real session problem logs the user out. A refused save (403 with a business
        // code such as FORBIDDEN or DATE_NOT_ALLOWED) must keep the user signed in.
        if (response.status === 401 || (response.status === 403 && (payload.error === 'UNAUTHORIZED' || payload.error === 'SESSION_SCOPE_FORBIDDEN'))) err.code = 'AUTH_EXPIRED';
        else if (payload.error === 'DATE_NOT_ALLOWED') err.message = 'لا يمكنك تسجيل أو تعديل رصد يوم غير اليوم الحالي. اطلب من الإدارة تفعيل صلاحية تعديل التاريخ.';
        else if (response.status === 403 && payload.error === 'FORBIDDEN') err.message = 'ليست لديك صلاحية تعديل هذا السجل.';
        lastConnectionError = err;
        throw err;
      }
      lastConnectionError = null;
      if (op === 'upsert') {
        var saveAction = payload.saveAction;
        if (Object.prototype.hasOwnProperty.call(payload, 'saveAction')) delete payload.saveAction;
        showSavedToast(isDelete ? 'تم الحذف' : (saveAction === 'updated' ? 'تم التعديل' : 'تم الحفظ'));
      } else if (op === 'bulkUpsert' || op === 'importBatch') showSavedToast('تم الحفظ');
      else if (op === 'delete') showSavedToast('تم الحذف');
      return payload;
    } finally {
      if (isMutation) endLoadingOperation();
    }
  }
  async function publicRequest(op, fields) {
    var response;
    try {
      response = await fetch(PUBLIC_EDGE_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'apikey': PUBLISHABLE_KEY }, body: JSON.stringify(Object.assign({ op: op }, fields || {})) });
    } catch (_) { throw new Error('تعذر الاتصال بخدمة النتائج العامة. تحقق من الإنترنت وحاول مرة أخرى.'); }
    var payload = {}; try { payload = await response.json(); } catch (_) {}
    if (!response.ok) { var e = new Error(payload.error || ('HTTP_' + response.status)); e.status = response.status; throw e; }
    return payload;
  }
  async function booksRequest(op, fields) {
    var isMutation = op === 'finalizeUpload' || op === 'delete';
    if (isMutation) beginLoadingOperation(op === 'delete' ? 'جارٍ حذف الكتاب...' : 'جارٍ حفظ الكتاب...');
    try {
      var response = await fetch(BOOKS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'apikey': PUBLISHABLE_KEY, 'Authorization': 'Bearer ' + sessionToken }, body: JSON.stringify(Object.assign({ op: op }, fields || {})) });
      var payload = {}; try { payload = await response.json(); } catch (_) {}
      if (!response.ok) { var e = new Error(payload.error || ('HTTP_' + response.status)); e.status = response.status; throw e; }
      if (op === 'finalizeUpload') showSavedToast('تم الحفظ');
      else if (op === 'delete') showSavedToast('تم الحذف');
      return payload;
    } finally {
      if (isMutation) endLoadingOperation();
    }
  }
  function showSavedToast(message) {
    if (!document || !document.body) return;
    var overlay = document.getElementById('majd-save-toast-overlay');
    var card = document.getElementById('majd-save-toast');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'majd-save-toast-overlay';
      overlay.setAttribute('role', 'status');
      overlay.setAttribute('aria-live', 'polite');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(16,28,25,.22);opacity:0;transition:opacity .22s ease;pointer-events:none;';
      card = document.createElement('div');
      card.id = 'majd-save-toast';
      card.style.cssText = 'min-width:230px;max-width:calc(100vw - 40px);padding:24px 32px;border-radius:18px;background:#fff;color:#075c4c;box-shadow:0 16px 48px rgba(0,0,0,.25);text-align:center;font-size:20px;font-weight:800;';
      var icon = document.createElement('div');
      icon.textContent = '✓';
      icon.style.cssText = 'display:flex;align-items:center;justify-content:center;width:46px;height:46px;margin:0 auto 12px;border-radius:50%;background:#087358;color:#fff;font-size:28px;line-height:1;';
      var label = document.createElement('div');
      label.id = 'majd-save-toast-text';
      card.appendChild(icon);
      card.appendChild(label);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
    }
    var label = document.getElementById('majd-save-toast-text');
    if (label) label.textContent = message || 'تم الحفظ';
    overlay.style.display = 'flex';
    overlay.style.opacity = '1';
    if (saveToastTimer) clearTimeout(saveToastTimer);
    saveToastTimer = setTimeout(function () {
      overlay.style.opacity = '0';
      setTimeout(function () { if (overlay && overlay.parentNode) overlay.style.display = 'none'; }, 260);
    }, 1800);
  }
  var loadingCardOverlay = null;
  var loadingCardPinned = false;
  var loadingOperationCount = 0;
  var loadingRemoveTimer = null;
  /* One loader for login, cloud loading, saving and deleting. Steps show only for the login flow. */
  var LOADER_CSS = '' +
    '@keyframes majdLoaderSpin{to{transform:rotate(360deg)}}' +
    '@keyframes majdLoaderSpinBack{to{transform:rotate(-360deg)}}' +
    '@keyframes majdLoaderGlow{0%,100%{box-shadow:0 0 0 0 rgba(199,162,74,.45),0 10px 40px rgba(0,0,0,.35)}50%{box-shadow:0 0 0 18px rgba(199,162,74,0),0 10px 40px rgba(0,0,0,.35)}}' +
    '@keyframes majdLoaderBar{0%{transform:translateX(120%)}100%{transform:translateX(-120%)}}' +
    '@keyframes majdLoaderDot{0%,100%{transform:scale(1)}50%{transform:scale(1.35)}}' +
    '@keyframes majdLoaderIn{from{opacity:0}to{opacity:1}}' +
    '#majd-loading-card-overlay{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:20px;direction:rtl;font-family:inherit;color:#fff;background:radial-gradient(circle at 50% 38%,#17604d 0%,#0F3D33 52%,#07231d 100%);}' +
    '#majd-loading-card-overlay .ml-wrap{width:min(320px,100%);text-align:center}' +
    '#majd-loading-card-overlay .ml-emblem{position:relative;width:132px;height:132px;margin:0 auto 18px}' +
    '#majd-loading-card-overlay .ml-ring{position:absolute;inset:0;border-radius:50%;border:3px solid transparent;border-top-color:#C7A24A;border-left-color:rgba(199,162,74,.35);animation:majdLoaderSpin 1.4s linear infinite}' +
    '#majd-loading-card-overlay .ml-ring2{inset:9px;border-top-color:transparent;border-left-color:transparent;border:2px dashed rgba(55,181,139,.7);animation:majdLoaderSpinBack 6s linear infinite}' +
    '#majd-loading-card-overlay .ml-logo{position:absolute;inset:22px;border-radius:50%;overflow:hidden;background:#fff;display:flex;align-items:center;justify-content:center;animation:majdLoaderGlow 2.2s ease-in-out infinite}' +
    '#majd-loading-card-overlay .ml-logo img{width:100%;height:100%;object-fit:cover}' +
    '#majd-loading-card-overlay .ml-title{font-size:24px;font-weight:800;color:#E3C772;letter-spacing:.5px;margin-bottom:4px}' +
    '#majd-loading-card-overlay .ml-text{min-height:48px;font-size:16px;font-weight:700;line-height:1.6;color:#e9f7f2}' +
    '#majd-loading-card-overlay .ml-bar{position:relative;height:5px;margin:12px auto 0;width:78%;border-radius:5px;background:rgba(255,255,255,.14);overflow:hidden}' +
    '#majd-loading-card-overlay .ml-bar:after{content:"";position:absolute;inset:0;width:45%;border-radius:5px;background:linear-gradient(90deg,#C7A24A,#F0D98A);animation:majdLoaderBar 1.3s ease-in-out infinite}' +
    '#majd-loading-card-overlay .ml-steps{display:flex;justify-content:center;align-items:flex-start;gap:0;margin:0 auto 14px;width:100%}' +
    '#majd-loading-card-overlay .ml-step{flex:1;position:relative;font-size:12px;font-weight:700;color:rgba(233,247,242,.55)}' +
    '#majd-loading-card-overlay .ml-step:before{content:"";display:block;width:14px;height:14px;margin:0 auto 6px;border-radius:50%;background:rgba(255,255,255,.2);border:2px solid rgba(255,255,255,.35);position:relative;z-index:1}' +
    '#majd-loading-card-overlay .ml-step:after{content:"";position:absolute;top:6px;left:50%;width:100%;height:2px;background:rgba(255,255,255,.2)}' +
    '#majd-loading-card-overlay .ml-step:first-child:after{display:none}' +
    '#majd-loading-card-overlay .ml-step.done{color:#E3C772}' +
    '#majd-loading-card-overlay .ml-step.done:before{background:#C7A24A;border-color:#C7A24A}' +
    '#majd-loading-card-overlay .ml-step.done:after,#majd-loading-card-overlay .ml-step.active:after{background:#C7A24A}' +
    '#majd-loading-card-overlay .ml-step.active{color:#fff}' +
    '#majd-loading-card-overlay .ml-step.active:before{background:#F0D98A;border-color:#C7A24A;animation:majdLoaderDot 1s ease-in-out infinite}' +
    'html.majd-restoring #main-menu-handle,html.majd-restoring #main-menu-drawer,html.majd-restoring #menu-overlay,html.majd-loading #main-menu-handle,html.majd-loading #main-menu-drawer,html.majd-loading #menu-overlay{visibility:hidden!important}' +
    '#majd-loading-card-overlay.ml-out{opacity:0;transform:scale(1.04);pointer-events:none;transition:opacity .45s ease,transform .45s ease}' +
    '@media (prefers-reduced-motion:reduce){#majd-loading-card-overlay.ml-out{transform:none;transition:opacity .15s linear}}' +
    '@media (prefers-reduced-motion:reduce){#majd-loading-card-overlay *,#majd-loading-card-overlay{animation-duration:.01ms!important;animation-iteration-count:1!important}}';
  var LOADER_STEPS = ['التحقق من الدخول', 'تحميل البيانات', 'جاهز'];
  function loaderStepFor(message) {
    var m = String(message || '');
    if (/حفظ|حذف|رفع|المصروف/.test(m)) return 0;
    if (/تحميل/.test(m)) return 2;
    if (/التحقق/.test(m)) return 1;
    return 0;
  }
  function renderLoadingCard(message) {
    if (!document || !document.body) return;
    if (loadingRemoveTimer) { clearTimeout(loadingRemoveTimer); loadingRemoveTimer = null; }
    if (!document.getElementById('majd-loading-card-style')) {
      var style = document.createElement('style');
      style.id = 'majd-loading-card-style';
      style.textContent = LOADER_CSS;
      document.head.appendChild(style);
    }
    if (!loadingCardOverlay) {
      var overlay = document.createElement('div');
      overlay.id = 'majd-loading-card-overlay';
      overlay.setAttribute('role', 'status');
      overlay.setAttribute('aria-live', 'polite');
      overlay.innerHTML = '<div class="ml-wrap"><div class="ml-emblem"><div class="ml-ring"></div><div class="ml-ring ml-ring2"></div><div class="ml-logo"><img alt="" src="public/almajd-logo-round.png" onerror="this.style.display=\'none\'"></div></div>' +
        '<div class="ml-title">معهد المجد</div><div class="ml-steps" id="majd-loading-card-steps"></div><div class="ml-text" id="majd-loading-card-text"></div><div class="ml-bar"></div></div>';
      document.body.appendChild(overlay);
      loadingCardOverlay = overlay;
    }
    var label = document.getElementById('majd-loading-card-text');
    if (label) label.textContent = message || 'جارٍ التحميل...';
    var steps = document.getElementById('majd-loading-card-steps');
    if (steps) {
      var step = loaderStepFor(message);
      if (!step) { steps.style.display = 'none'; }
      else {
        steps.style.display = 'flex';
        steps.innerHTML = LOADER_STEPS.map(function (name, i) { return '<div class="ml-step ' + (i + 1 < step ? 'done' : (i + 1 === step ? 'active' : '')) + '">' + name + '</div>'; }).join('');
      }
    }
    loadingCardOverlay.style.display = 'flex';
    try { document.documentElement.classList.add('majd-loading'); } catch (_) { }
  }
  function removeLoadingCard() {
    if (loadingRemoveTimer) { clearTimeout(loadingRemoveTimer); loadingRemoveTimer = null; }
    if (loadingCardOverlay) {
      /* smooth exit: fade out with a slight zoom (about 0.45 s), then remove; a new loader can start meanwhile */
      var leaving = loadingCardOverlay;
      loadingCardOverlay = null;
      Array.prototype.forEach.call(leaving.querySelectorAll('[id]'), function (el) { el.removeAttribute('id'); });
      leaving.classList.add('ml-out');
      setTimeout(function () {
        if (leaving.parentNode) leaving.parentNode.removeChild(leaving);
        /* side menu stays hidden for the whole time a loader is on screen, fade-out included */
        if (!loadingCardOverlay) { try { document.documentElement.classList.remove('majd-loading'); } catch (_) { } }
      }, 520);
    }
  }
  /* Short grace period: if another stage starts right after this one ends, the loader stays on screen with no flicker. */
  function scheduleRemoveLoadingCard() {
    if (loadingRemoveTimer) clearTimeout(loadingRemoveTimer);
    loadingRemoveTimer = setTimeout(function () {
      loadingRemoveTimer = null;
      if (loadingOperationCount === 0 && !loadingCardPinned) removeLoadingCard();
    }, 250);
  }
  function showLoadingCard(message) {
    loadingCardPinned = true;
    renderLoadingCard(message);
  }
  function hideLoadingCard() {
    loadingCardPinned = false;
    if (loadingOperationCount > 0) {
      if (loadingCardOverlay) loadingCardOverlay.style.display = 'flex';
      return;
    }
    scheduleRemoveLoadingCard();
  }
  function beginLoadingOperation(message) {
    loadingOperationCount++;
    renderLoadingCard(message);
  }
  function endLoadingOperation() {
    if (loadingOperationCount > 0) loadingOperationCount--;
    if (loadingOperationCount === 0 && !loadingCardPinned) scheduleRemoveLoadingCard();
  }
  window.showLoadingCard = showLoadingCard;
  window.hideLoadingCard = hideLoadingCard;
  window.setCloudLoadStatus = function (text, isError) { setLoadStatus('app-screen', text, !!isError); };
  function localMatches(record, filters) {
    return (filters || []).every(function (f) {
      var value = String(f.field || '').split('.').reduce(function (v, k) { return v == null ? undefined : v[k]; }, record);
      if (f.op === '==') return String(value == null ? '' : value) === String(f.value == null ? '' : f.value);
      if (f.op === '!=') return String(value == null ? '' : value) !== String(f.value == null ? '' : f.value);
      if (f.op === 'in') return Array.isArray(f.value) && f.value.map(String).includes(String(value));
      if (f.op === 'array-contains') return Array.isArray(value) && value.map(String).includes(String(f.value));
      return true;
    });
  }
  function docSnapshot(row, ref) {
    var value = row ? Object.assign({}, row) : null;
    return { id: value && String(value.id), exists: !!value, data: function () { return value ? Object.assign({}, value) : null; }, ref: ref || null };
  }
  function collection(name) {
    var filters = [], max = 10000;
    var api = {
      where: function (field, op, value) { filters.push({ field: String(field), op: String(op), value: value }); return api; },
      limit: function (n) { max = Math.max(1, Math.min(Number(n) || 1, 10000)); return api; },
      orderBy: function () { return api; },
      doc: function (id) {
        id = String(id);
        var ref = {
          id: id,
          set: async function (data, options) {
            quota.writes++;
            var r = await request('upsert', { collection: name, id: id, data: data || {}, merge: !!(options && options.merge) });
            return r.record || r;
          },
          update: async function (data) {
            quota.writes++;
            var r = await request('upsert', { collection: name, id: id, data: data || {}, merge: true });
            return r.record || r;
          },
          get: async function () { quota.reads++; var r = await request('get', { collection: name, id: id }); return docSnapshot(r.record, ref); },
          delete: async function () { quota.deletes++; return request('delete', { collection: name, id: id }); }
        };
        return ref;
      },
      get: async function () {
        quota.reads++;
        var r = await request('list', { collection: name, filters: filters, limit: max });
        var rows = (r.records || []).filter(function (x) { return localMatches(x, filters); });
        return { empty: rows.length === 0, docs: rows.map(function (x) { var row = Object.assign({}, x); var ref = api.doc(String(row.id)); return { id: String(row.id), ref: ref, data: function () { return Object.assign({}, row); } }; }) };
      }
    };
    return api;
  }
  async function readAll(name) {
    var r = await request('list', { collection: name, limit: 10000 });
    var rows = Array.isArray(r.records) ? r.records.slice() : [];
    // The server reports total/truncated. Fetch the remaining pages so nothing is cut silently.
    var guard = 0;
    while (r && r.truncated === true && rows.length < Number(r.total || 0) && guard++ < 50) {
      r = await request('list', { collection: name, limit: 10000, offset: rows.length });
      var more = Array.isArray(r.records) ? r.records : [];
      if (!more.length) break;
      rows = rows.concat(more);
    }
    return rows;
  }
  /* Fifth year shows only attendance, behavior and recitation: blank old new/old/homework/tajweed grades in memory (stored data is untouched). */
  function hideFifthOld_(list) {
    return (list || []).map(function (r) {
      if (!r || String(r.className || '').indexOf('\u062e\u0627\u0645\u0633\u0629') !== 0) return r;
      var c = Object.assign({}, r);
      ['newLesson', 'oldRevision', 'homework', 'tajweed'].forEach(function (k) { if (c[k]) c[k] = null; });
      if (c.total !== undefined && c.total !== null && c.total !== '') c.total = (Number(c.attendance) || 0) + (Number(c.behavior) || 0) + (Number(c.recitation) || 0);
      return c;
    });
  }
  /* الصلاحيات المشتركة للرجوع بالتاريخ: سجل يقرأه كل الموظفين لأن حساب المدير مقصور على المدير. */
  async function loadSharedDailyDatePermissions() {
    try {
      var r = await request('list', { collection: 'appControl', filters: [{ field: 'id', op: '==', value: 'dailyDatePermissions' }], limit: 5 });
      var rows = Array.isArray(r && r.records) ? r.records : [];
      var rec = rows.filter(function (x) { return String((x && x.id) || '') === 'dailyDatePermissions'; })[0];
      var perms = rec && rec.permissions;
      w.__majdDailyDatePerms = (perms && typeof perms === 'object' && !Array.isArray(perms)) ? perms : {};
    } catch (e) {
      if (!w.__majdDailyDatePerms || typeof w.__majdDailyDatePerms !== 'object') w.__majdDailyDatePerms = {};
    }
    try { if (typeof w.applyDailyDateEditPermission_ === 'function') w.applyDailyDateEditPermission_(); } catch (_) {}
    return w.__majdDailyDatePerms;
  }
  w.loadSharedDailyDatePermissions = loadSharedDailyDatePermissions;

  async function hydrateMain() {
    var names = ['students', 'dailyRecords', 'shariaGrades', 'notes', 'results', 'payments'];
    if (w.currentTeacher && (w.currentTeacher.role === 'admin' || w.currentTeacher.isAdmin || w.currentTeacher.username === 'admin')) names.push('teachers');
    var pairs = await Promise.all(names.map(async function (name) { return [name, await readAll(name)]; }));
    var map = Object.fromEntries(pairs);
    w.studentsData = (map.students || []).map(function (student) { return typeof w.applyDataMapping === 'function' ? w.applyDataMapping(student) : student; });
    w.dailyRecords = hideFifthOld_(map.dailyRecords || []);
    w.shariaGradesData = map.shariaGrades || [];
    w.notesData = map.notes || [];
    w.resultsData = map.results || [];
    w.teachersData = map.teachers || (w.currentTeacher ? [Object.assign({}, w.currentTeacher)] : []);
    await loadSharedDailyDatePermissions();
    try { memoryStorage.setItem('studentsData', JSON.stringify(w.studentsData)); memoryStorage.setItem('dailyRecords', JSON.stringify(w.dailyRecords)); memoryStorage.setItem('shariaGradesData', JSON.stringify(w.shariaGradesData)); memoryStorage.setItem('notesData', JSON.stringify(w.notesData)); memoryStorage.setItem('resultsData', JSON.stringify(w.resultsData)); memoryStorage.setItem('teachersData', JSON.stringify(w.teachersData)); } catch (_) {}
  }
  function setLoadStatus(rootId, text, isError) {
    var root = document.getElementById(rootId);
    if (!root) return;
    var id = 'majd-load-status-' + rootId;
    var box = document.getElementById(id);
    if (!text) { if (box && box.parentNode) box.parentNode.removeChild(box); return; }
    if (!isError && loadingCardOverlay) { if (box && box.parentNode) box.parentNode.removeChild(box); return; }
    if (!box) {
      box = document.createElement('div'); box.id = id; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite');
      root.insertBefore(box, root.firstChild);
    }
    box.textContent = text;
    box.style.cssText = 'padding:10px 14px;margin:8px 12px;border-radius:10px;text-align:center;font-weight:700;position:relative;z-index:10;background:' + (isError ? '#fff1f0' : '#e9f7f2') + ';color:' + (isError ? '#a61b1b' : '#075c4c') + ';border:1px solid ' + (isError ? '#f3b8b3' : '#a9d9cc') + ';';
    if (isError) setTimeout(function () { if (box && box.parentNode) box.parentNode.removeChild(box); }, 12000);
  }
  function safelyRefresh(name) {
    try { if (typeof w[name] === 'function') w[name](); }
    catch (e) { console.warn('تعذر تحديث جزء من الواجهة بعد التحميل:', name, e); }
  }
  function refreshMainViews() {
    var user = w.currentTeacher;
    if (!user) return;
    var isManager = user.username === 'admin' || user.assignedClass === 'الكل';
    if (isManager) {
      try {
        if (typeof w.ensureStudentLoginCodes === 'function') {
          w.studentsData = w.ensureStudentLoginCodes(w.studentsData || []);
          memoryStorage.setItem('studentsData', JSON.stringify(w.studentsData));
        }
      } catch (e) { console.warn('تعذر تحديث أكواد الطلاب:', e); }
      ['renderTeachersTable', 'renderStudentsTable', 'renderClassCards', 'populateAnalysisStudents', 'populateAnalysisWeeks'].forEach(safelyRefresh);
    }
    ['ensureAllClassSelects_', 'populatePaymentsClasses', 'updatePaymentsStudentList', 'populatePaymentReportClasses', 'updatePaymentReportStudentList', 'populateNotesClasses', 'updateNotesStudentList', 'updateStudentListDropdown', 'populateWeeks', 'renderDailyTable', 'renderAttendanceTable', 'renderWeeklyTable', 'renderMonthlyReport', 'renderManagerView', 'renderClassStatusTable', 'renderNotesTable', 'renderPaymentReportTable', 'renderPaymentsTable', 'renderTopStudents', 'refreshDailyRecordsVerificationVisibility_'].forEach(safelyRefresh);
  }
  async function changeInitialPassword(currentPassword) {
    var first = w.prompt('هذه أول مرة تسجل فيها. أنشئ كلمة مرور جديدة (12 حرفًا على الأقل):');
    if (first === null) throw new Error('يلزم تغيير كلمة المرور الأولى قبل الدخول.');
    var second = w.prompt('أعد كتابة كلمة المرور الجديدة للتأكيد:');
    if (second === null || first !== second) throw new Error('كلمتا المرور غير متطابقتين. أعد تسجيل الدخول.');
    await request('changePassword', { currentPassword: currentPassword, newPassword: first });
  }
  async function doLogin(username, password, mode) {
    var result = await request('login', { username: username, password: password, mode: mode || 'staff' }, '');
    sessionToken = result.token;
    storeSessionToken_(sessionToken);
    if (result.mustChangePassword) await changeInitialPassword(password);
    return typeof w.applyDataMapping === 'function' ? w.applyDataMapping(result.user) : result.user;
  }

  w.__MAJD_SUPABASE__ = {
    projectUrl: PROJECT_URL,
    endpoint: EDGE_URL,
    request: request,
    getSession: function () { return !!sessionToken; },
    getLastError: function () { return lastConnectionError; },
    healthCheck: async function () { return request('health', {}, sessionToken); }
  };
  w.defaultTeachers = [];
  w.__MAJD_LOCAL_DISABLED__ = false;
  w.uselocaldata = true;
  w.localIsAvailable = function () { return !!sessionToken; };
  w.localDatabase = function () { return { collection: collection }; };
  w.syncDataFromLocal = async function () {
    if (!sessionToken || !w.currentTeacher) return false;
    await hydrateMain();
    refreshMainViews();
    return true;
  };
  w.MajdDailyLocalAdapter = {
    isAvailable: function () { return !!sessionToken; },
    save: async function (record) { var r = await request('upsert', { collection: 'dailyRecords', id: String(record.id || record.recordId), data: record, merge: true }); return r.record || record; },
    delete: async function (id) { await request('delete', { collection: 'dailyRecords', id: String(id) }); return true; }
  };
  w.MajdLocalDataAPI = {
    isAvailable: function () { return !!sessionToken; }, database: function () { return w.localDatabase(); }, collection: collection,
    writeRecord: async function (c, id, data, options) { quota.writes++; var r = await request('upsert', { collection: c, id: String(id), data: data || {}, merge: !!(options && options.merge) }); return r.record || r; },
    deleteRecord: async function (c, id) { quota.deletes++; return request('delete', { collection: c, id: String(id) }); },
    readRecord: async function (c, id) { quota.reads++; var r = await request('get', { collection: c, id: String(id) }); return r.record || null; },
    listWafdeenSessionData: async function (options) { if (!options || options.purpose !== 'report') throw new Error('REPORT_ONLY_IN_MAIN_SITE'); quota.reads++; var fields = { purpose: 'report', month: String(options.month || '') }; var r = await request('listWafdeenSessionData', fields); if (!Array.isArray(r.students) || !Array.isArray(r.dailySessions) || !Array.isArray(r.usage)) throw new Error('INVALID_WAFDEEN_SESSION_RESPONSE'); return r; },
    updateVerified: async function (c, id, patch) { var old = await w.MajdLocalDataAPI.readRecord(c, id) || {}; return w.MajdLocalDataAPI.writeRecord(c, id, Object.assign({}, old, patch || {}, { id: String(id) }), { merge: true }); },
    saveAndVerifySharia: async function (id, record) { return w.MajdLocalDataAPI.writeRecord('shariaGrades', id, record, { merge: true }); },
    migrateLegacyDailyRecords: async function () { return false; },
    getPayments: async function () { return readAll('payments'); },
    savePayment: async function (record) { return w.MajdLocalDataAPI.writeRecord('payments', record.id, record, { merge: true }); },
    deletePayment: async function (id) { await w.MajdLocalDataAPI.deleteRecord('payments', id); return { deleted: true }; },
    savePaymentAction: async function (action, id, record) { if (String(action).toLowerCase().includes('delete')) return w.MajdLocalDataAPI.deletePayment(id); return w.MajdLocalDataAPI.writeRecord('payments', id, record, { merge: true }); },
    dailyQuotaRead: function () { return Object.assign({}, quota); },
    findStudentByLoginCode: async function (code) { var r = await publicRequest('findStudentByLoginCode', { code: String(code || '') }); if (!r.student) return null; w.studentsData = [r.student]; w.dailyRecords = hideFifthOld_(r.dailyRecords || []); return r.student; }, findResultByCode: async function (code) { var r = await publicRequest('findResultByCode', { code: String(code || '') }); return r.result || null; },
    flushLocalRenderQueue: async function () { return true; },
    loadBooks: async function () { var r = await booksRequest('list'); return r.books || []; }, uploadBook: async function (file, title, level, subject, onProgress) {
      if (!file || file.size > 25 * 1024 * 1024 || !/\.pdf$/i.test(file.name || '')) throw new Error('اختر ملف PDF حجمه 25 ميجابايت أو أقل.');
      if (!sessionToken) throw new Error('UNAUTHORIZED');
      beginLoadingOperation('جارٍ رفع الكتاب...');
      try {
        var meta = { title: title, level: Number(level), subject: subject, fileName: file.name };
        var p = await booksRequest('prepareUpload', meta);
        if (onProgress) onProgress(20);
        var up = await fetch(p.uploadUrl, { method: 'PUT', headers: { 'apikey': PUBLISHABLE_KEY, 'Content-Type': 'application/pdf', 'x-upsert': 'false' }, body: file });
        if (!up.ok) throw new Error('STORAGE_UPLOAD_FAILED_' + up.status);
        if (onProgress) onProgress(80);
        var done = await booksRequest('finalizeUpload', { id: p.id, storagePath: p.storagePath, title: meta.title, level: meta.level, subject: meta.subject, fileName: meta.fileName });
        if (onProgress) onProgress(100);
        return done.book;
      } finally { endLoadingOperation(); }
    }, deleteBookFromDrive: async function (id) { await booksRequest('delete', { id: String(id) }); return true; },
  };
  w.localdataWriteRecord_ = async function (c, id, data, options) { return w.MajdLocalDataAPI.writeRecord(c, id, data, options); };
  w.deletelocaldataRecord = async function (c, id) { return w.MajdLocalDataAPI.deleteRecord(c, id); };

  /* ---- بوابة الدخول: لا يدخل أي معلم قبل تحميل بيانات السحابة وأسماء الطلاب ---- */
  function studentsLoaded_() {
    var list = Array.isArray(w.studentsData) ? w.studentsData : [];
    return list.some(function (s) { return s && String(s.name || s.studentName || '').trim() !== ''; });
  }
  function purgeTeacherCaches_(exceptUser) {
    try {
      var keep = exceptUser ? 'majdCache:' + String(exceptUser).toLowerCase() : null;
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf('majdCache:') === 0 && k !== keep) localStorage.removeItem(k); });
    } catch (_) { }
  }
  function saveTeacherCache_() {
    try {
      var u = w.currentTeacher && w.currentTeacher.username;
      if (!u) return;
      purgeTeacherCaches_(u);
      localStorage.setItem('majdCache:' + String(u).toLowerCase(), JSON.stringify({ savedAt: Date.now(), students: w.studentsData || [] }));
    } catch (_) { }
  }
  function resetSession_() {
    sessionToken = ''; clearSessionToken_(); w.currentTeacher = null;
    try { persistentAuthStorage.removeItem('currentTeacher'); } catch (_) { }
    w.studentsData = []; w.dailyRecords = []; w.shariaGradesData = []; w.notesData = []; w.resultsData = [];
    purgeTeacherCaches_(null);
  }
  function loadFailMessage_(e) {
    if (e && (e.code === 'AUTH_EXPIRED' || e.status === 401 || e.status === 403)) return 'انتهت الجلسة. سجّل الدخول من جديد.';
    if (e && e.code === 'NO_STUDENTS') return 'تعذر تحميل أسماء الطلاب من السحابة، لذلك لم يتم فتح الموقع. سجّل الدخول مرة أخرى.';
    return 'تعذر تحميل البيانات من السحابة، لذلك لم يتم فتح الموقع. تحقق من الاتصال وسجّل الدخول مرة أخرى.';
  }
  async function loadCloudOrThrow_() {
    await hydrateMain();
    if (!studentsLoaded_()) { var e = new Error('NO_STUDENTS'); e.code = 'NO_STUDENTS'; throw e; }
  }
  w.handleLogin = async function () {
    var username = (document.getElementById('username') || {}).value || '';
    var password = (document.getElementById('password') || {}).value || '';
    var btn = document.querySelector('#login-screen button[onclick*="handleLogin"]');
    if (!username.trim() || !password) return w.showMessage('login-msg', 'يرجى إدخال اسم المستخدم وكلمة المرور', 'error');
    if (btn) { btn.disabled = true; btn.dataset.oldText = btn.innerText; }
    showLoadingCard('جارٍ التحقق من بيانات الدخول...');
    var ticket = ++loadGeneration;
    try {
      var teacher = await doLogin(username.trim(), password, 'staff');
      w.currentTeacher = teacher;
      showLoadingCard('جارٍ تحميل بيانات الموقع وأسماء الطلاب من السحابة، يرجى الانتظار...');
      try { await loadCloudOrThrow_(); }
      catch (loadError) {
        if (ticket !== loadGeneration) return;
        console.error('تحميل بيانات الموقع بعد الدخول:', loadError);
        resetSession_(); hideLoadingCard();
        w.showMessage('login-msg', loadFailMessage_(loadError), 'error');
        return;
      }
      if (ticket !== loadGeneration || !w.currentTeacher) return;
      persistentAuthStorage.setItem('currentTeacher', JSON.stringify(w.currentTeacher));
      saveTeacherCache_();
      if (typeof w.checkMandatoryAppUpdate === 'function' && !(await w.checkMandatoryAppUpdate())) { hideLoadingCard(); return; }
      w.showAppScreen();
      refreshMainViews();
      setLoadStatus('app-screen', '', false);
      hideLoadingCard();
    } catch (e) {
      hideLoadingCard();
      resetSession_();
      w.showMessage('login-msg', e.status === 401 ? 'اسم المستخدم أو كلمة المرور غير صحيحة' : (e.message || 'تعذر الاتصال بالخادم. حاول مرة أخرى.'), 'error');
    } finally { if (btn) { btn.disabled = false; btn.innerText = btn.dataset.oldText || 'تسجيل الدخول'; } }
  };
  w.handleLogout = async function () {
    var ok = await w.siteConfirm('تأكيد تسجيل الخروج', 'هل أنت متأكد من رغبتك في تسجيل الخروج؟', 'تسجيل الخروج', true);
    if (!ok) return;
    loadGeneration++;
    hideLoadingCard();
      sessionToken = ''; clearSessionToken_(); w.currentTeacher = null;
    persistentAuthStorage.removeItem('currentTeacher'); purgeTeacherCaches_(null);
    w.showLoginScreen();
  };
  w.MajdLocalDataAPI.flushLocalRenderQueue = function () { return Promise.resolve(true); };
  w.MajdLocalDataAPI.isConnected = function () { return !!sessionToken; };

  /* عند فتح الموقع بجلسة محفوظة: لا تُفتح الشاشة إلا بعد نجاح تحميل السحابة وأسماء الطلاب */
  var origOnload_ = w.onload;
  /* Refresh with a saved session: the loader goes up immediately and the login screen stays hidden (index.html adds
     the majd-restoring class before the first paint) until the app is ready. The login screen is only revealed when
     the session is really missing or rejected. */
  function endRestoring_() {
    try { document.documentElement.classList.remove('majd-restoring'); } catch (_) { }
  }
  var restoring_ = false;
  try { restoring_ = document.documentElement.classList.contains('majd-restoring') && !!w.currentTeacher; } catch (_) { }
  if (restoring_) showLoadingCard('جارٍ التحقق من الجلسة وتحميل أسماء الطلاب من السحابة...');
  else endRestoring_();
  w.onload = async function (ev) {
    var failMsg = '', result;
    try {
      if (w.currentTeacher) {
        try { var appEl = document.getElementById('app-screen'); if (appEl) appEl.classList.add('hidden'); } catch (_) { }
        showLoadingCard('جارٍ التحقق من الجلسة وتحميل أسماء الطلاب من السحابة...');
        if (!sessionToken) failMsg = 'انتهت الجلسة. سجّل الدخول من جديد.';
        else {
          try { await loadCloudOrThrow_(); saveTeacherCache_(); }
          catch (e) { console.error('تحميل بيانات الجلسة المحفوظة:', e); failMsg = loadFailMessage_(e); }
        }
        if (failMsg) { resetSession_(); endRestoring_(); hideLoadingCard(); }
      }
      result = typeof origOnload_ === 'function' ? await origOnload_.call(w, ev) : undefined;
    } finally {
      /* keep the loader up through the app's own start-up, then reveal whatever screen is ready */
      endRestoring_();
      hideLoadingCard();
    }
    if (failMsg && typeof w.showMessage === 'function') w.showMessage('login-msg', failMsg, 'error');
    return result;
  };
})(window);

