/* ===== ./js/core/admin-analysis-visibility.js ===== */
var __values = (this && this.__values) || function(o) {
    var s = typeof Symbol === "function" && Symbol.iterator, m = s && o[s], i = 0;
    if (m) return m.call(o);
    if (o && typeof o.length === "number") return {
        next: function () {
            if (o && i >= o.length) o = void 0;
            return { value: o && o[i++], done: !o };
        }
    };
    throw new TypeError(s ? "Object is not iterable." : "Symbol.iterator is not defined.");
};
/* =========================================================
   Login storage policy
   Keep the authenticated staff session until explicit logout.
   The password is never stored.
   ========================================================= */
var memoryStorage = (function () {
    var store = Object.create(null);
    return {
        getItem: function (key) { return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null; },
        setItem: function (key, value) { store[key] = String(value); },
        removeItem: function (key) { delete store[key]; },
        clear: function () { Object.keys(store).forEach(function (key) { delete store[key]; }); }
    };
})();
var persistentAuthStorage = (function () {
    var localStore = null;
    var sessionStore = null;
    try { localStore = window.localStorage; } catch (_) { }
    try { sessionStore = window.sessionStorage; } catch (_) { }
    function authValueWithoutPassword(value) {
        if (value == null) return value;
        try {
            var parsed = JSON.parse(String(value));
            if (parsed && typeof parsed === 'object' && Object.prototype.hasOwnProperty.call(parsed, 'password')) {
                delete parsed.password;
                return JSON.stringify(parsed);
            }
        } catch (_) { }
        return String(value);
    }
    function getFrom(store, key) {
        try { return store ? store.getItem(key) : null; } catch (_) { return null; }
    }
    function setIn(store, key, value) {
        try { if (store) { store.setItem(key, value); return true; } } catch (_) { }
        return false;
    }
    function removeFrom(store, key) {
        try { if (store) store.removeItem(key); } catch (_) { }
    }
    return {
        getItem: function (key) { return getFrom(localStore, key) || getFrom(sessionStore, key) || memoryStorage.getItem(key); },
        setItem: function (key, value) {
            var serialized = key === 'currentTeacher' ? authValueWithoutPassword(value) : String(value);
            removeFrom(localStore, key);
            removeFrom(sessionStore, key);
            if (!setIn(localStore, key, serialized) && !setIn(sessionStore, key, serialized)) memoryStorage.setItem(key, serialized);
        },
        removeItem: function (key) {
            removeFrom(localStore, key);
            removeFrom(sessionStore, key);
            memoryStorage.removeItem(key);
        },
        clear: function () {
            try { if (localStore) localStore.clear(); } catch (_) { }
            try { if (sessionStore) sessionStore.clear(); } catch (_) { }
            memoryStorage.clear();
        }
    };
})();
(function () {
    function hideAdminInsideAnalysis() {
        var analysis = document.querySelector('#analysis-section, .student-analysis-section, [id*="analysis"]');
        if (!analysis)
            return;
        analysis.querySelectorAll('#admin-tab,#backup-tab,#manager-tab,.admin-panel,.admin-section,[data-tab="admin"],[data-tab="backup"],[data-tab="manager"]')
            .forEach(function (el) { return el.style.setProperty('display', 'none', 'important'); });
    }
    document.addEventListener('DOMContentLoaded', function () {
        hideAdminInsideAnalysis();
        var target = document.body;
        if (target && target.nodeType === 1) {
            var observer = new MutationObserver(hideAdminInsideAnalysis);
            observer.observe(target, { childList: true, subtree: true });
        }
    });
})();
