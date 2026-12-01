/* ===== Bulk absence (غياب جماعي) =====
   One-tap absence for many students in the selected class and day.
   Safety rules (per the teacher's request):
   - a confirmation step lists exactly who will be marked before anything is saved;
   - students who already have a record that day are skipped, never overwritten;
   - every record is built by buildDailyAbsentRecord_(), the same builder the
     single "غياب" button uses, so records are identical in shape;
   - the result dialog offers a one-tap undo that deletes exactly the records
     this run created. */
(function () {
    'use strict';

    function bulkContext_() {
        var className = (document.getElementById('classSelect') || {}).value || '';
        var dateISO = (document.getElementById('recordDate') || {}).value || '';
        var dayName = (document.getElementById('daySelect') || {}).value || '';
        return { className: className, dateISO: dateISO, dayName: dayName };
    }

    function bulkStudentsForClass_(className) {
        return (window.studentsData || [])
            .filter(function (s) { return s && s.className === className && s.name; })
            .map(function (s) { return String(s.name); });
    }

    function bulkExistingRecordNames_(className, dateISO) {
        var names = {};
        (window.dailyRecords || []).forEach(function (r) {
            if (!r || r._deleted) return;
            if (String(r.className || '') !== className) return;
            if (String(r.dateISO || '').slice(0, 10) !== String(dateISO || '').slice(0, 10)) return;
            names[String(r.studentName || '')] = true;
        });
        return names;
    }

    function openBulkAbsent() {
        var ctx = bulkContext_();
        if (!ctx.className)
            return showMessage('app-msg', 'يرجى اختيار الصف أولاً', 'error');
        if (typeof teacherOwnsClass_ === 'function' && !teacherOwnsClass_(ctx.className))
            return showMessage('app-msg', 'لا يمكنك تسجيل غياب خارج الفصل المسند إليك.', 'error');
        if (!ctx.dateISO)
            return showMessage('app-msg', 'يرجى اختيار التاريخ أولاً', 'error');
        var students = bulkStudentsForClass_(ctx.className);
        if (!students.length)
            return showMessage('app-msg', 'لا يوجد طلاب مسجلون في هذا الفصل.', 'error');
        var existing = bulkExistingRecordNames_(ctx.className, ctx.dateISO);
        var rows = students.map(function (name, i) {
            var has = !!existing[name];
            return '<label style="display:flex;align-items:center;gap:10px;padding:8px 6px;border-bottom:1px solid #eee;cursor:' + (has ? 'not-allowed' : 'pointer') + ';">'
                + '<input type="checkbox" class="bulk-absent-check" value="' + String(name).replace(/"/g, '&quot;') + '"' + (has ? ' disabled' : '') + ' style="width:20px;height:20px;">'
                + '<span style="flex:1;font-weight:700;">' + String(name).replace(/</g, '&lt;') + '</span>'
                + (has ? '<span class="badge" style="background:#95a5a6;color:#fff;padding:3px 10px;border-radius:8px;">مسجل بالفعل</span>' : '')
                + '</label>';
        }).join('');
        var body = '<div style="margin-bottom:8px;color:#7f8c8d;font-size:.9em;">الصف: <strong>' + ctx.className + '</strong> — التاريخ: <strong>' + ctx.dateISO + '</strong><br>حدد الغائبين فقط. من لديه تسجيل هذا اليوم لن يتأثر.</div>'
            + '<div style="max-height:45vh;overflow-y:auto;border:1px solid #ddd;border-radius:10px;">' + rows + '</div>'
            + '<div style="margin-top:8px;"><button type="button" class="action-btn" id="bulkAbsentSelectAll">تحديد الكل غير المسجلين</button></div>';
        var buttons = '<button type="button" class="action-btn modal-success" id="bulkAbsentConfirmBtn">🚫 تسجيل غياب المحددين</button>'
            + '<button type="button" class="action-btn modal-cancel" onclick="closeSiteModal()">إلغاء</button>';
        showSiteModal('🚫 تسجيل غياب جماعي', body, buttons);
        document.getElementById('bulkAbsentSelectAll').onclick = function () {
            document.querySelectorAll('.bulk-absent-check:not(:disabled)').forEach(function (c) { c.checked = true; });
        };
        document.getElementById('bulkAbsentConfirmBtn').onclick = function () { confirmBulkAbsent_(ctx); };
    }

    async function confirmBulkAbsent_(ctx) {
        var picked = [...document.querySelectorAll('.bulk-absent-check:checked')].map(function (c) { return c.value; });
        if (!picked.length)
            return showMessage('app-msg', 'لم يتم تحديد أي طالب.', 'error');
        // Never overwrite: re-check right before saving.
        var existing = bulkExistingRecordNames_(ctx.className, ctx.dateISO);
        var todo = picked.filter(function (n) { return !existing[n]; });
        var skipped = picked.filter(function (n) { return existing[n]; });
        if (!todo.length) {
            closeSiteModal();
            return showMessage('app-msg', 'كل الطلاب المحددين مسجلون بالفعل هذا اليوم. لم يتغير شيء.', 'info');
        }
        var listHtml = todo.map(function (n) { return '<li><strong>' + n.replace(/</g, '&lt;') + '</strong></li>'; }).join('');
        var msg = 'سيتم تسجيل <strong>' + todo.length + '</strong> طالبًا غائبًا في <strong>' + ctx.className + '</strong> يوم <strong>' + ctx.dateISO + '</strong>:'
            + '<ul style="max-height:30vh;overflow-y:auto;text-align:right;line-height:2;">' + listHtml + '</ul>'
            + 'صفر في جميع الدرجات والأوقات، وسيظهرون في الكشف كـ «غائب».'
            + (skipped.length ? '<br>سيتم تخطي ' + skipped.length + ' لأن لديهم تسجيلاً بالفعل.' : '');
        var confirmed = await siteConfirm('🚫 تأكيد الغياب الجماعي', msg, 'نعم، سجّل غيابهم', true);
        if (!confirmed) return;
        await saveBulkAbsent_(ctx, todo);
    }

    async function saveBulkAbsent_(ctx, names) {
        if (typeof buildDailyAbsentRecord_ !== 'function')
            return showMessage('app-msg', 'وظيفة بناء سجل الغياب غير متاحة.', 'error');
        var created = [];
        var failed = [];
        for (var i = 0; i < names.length; i++) {
            var record = buildDailyAbsentRecord_(names[i], ctx.className, ctx.dateISO, ctx.dayName);
            if (localIsAvailable()) {
                try {
                    await window.MajdLocalDataAPI.writeRecord('dailyRecords', record.id, record, { merge: true });
                } catch (e) {
                    console.error('bulk absence save error:', e);
                    failed.push(names[i]);
                    continue;
                }
            }
            var idx = (window.dailyRecords || []).findIndex(function (r) { return String(r.id) === String(record.id); });
            if (idx > -1) window.dailyRecords[idx] = record;
            else window.dailyRecords.push(record);
            created.push(record.id);
        }
        try { memoryStorage.setItem('dailyRecords', JSON.stringify(window.dailyRecords)); } catch (_) { }
        try { if (typeof renderDailyTable === 'function') renderDailyTable(); } catch (_) { }
        closeSiteModal();
        var undoBtn = created.length
            ? '<button type="button" class="action-btn btn-warning" id="bulkAbsentUndoBtn">↩️ تراجع عن هذه التسجيلات (' + created.length + ')</button>'
            : '';
        showSiteModal('✅ تم تسجيل الغياب',
            'تم تسجيل <strong>' + created.length + '</strong> طالبًا غائبًا.'
            + (failed.length ? '<br><span style="color:var(--danger-color);">تعذر حفظ ' + failed.length + ' — أعد المحاولة لهم.</span>' : ''),
            undoBtn + '<button type="button" class="action-btn modal-success" onclick="closeSiteModal()">تم</button>');
        if (created.length)
            document.getElementById('bulkAbsentUndoBtn').onclick = function () { undoBulkAbsent_(created); };
    }

    async function undoBulkAbsent_(recordIds) {
        if (!localIsAvailable() || !window.MajdLocalDataAPI || typeof window.MajdLocalDataAPI.deleteRecord !== 'function')
            return showMessage('app-msg', 'اتصال الحذف غير متاح حاليًا.', 'error');
        var removed = 0;
        for (var i = 0; i < recordIds.length; i++) {
            try {
                await window.MajdLocalDataAPI.deleteRecord('dailyRecords', recordIds[i]);
                removed++;
            } catch (e) { console.error('bulk absence undo error:', e); }
        }
        var ids = {};
        recordIds.forEach(function (id) { ids[String(id)] = true; });
        window.dailyRecords = (window.dailyRecords || []).filter(function (r) { return !ids[String(r.id || r.recordId || '')]; });
        try { memoryStorage.setItem('dailyRecords', JSON.stringify(window.dailyRecords)); } catch (_) { }
        try { if (typeof renderDailyTable === 'function') renderDailyTable(); } catch (_) { }
        closeSiteModal();
        showMessage('app-msg', 'تم التراجع عن ' + removed + ' تسجيل غياب.', 'success');
    }

    function installBulkAbsentButton_() {
        if (document.getElementById('bulkAbsentBtn')) return;
        var anchor = document.getElementById('dailyClassSelect') || document.getElementById('classSelect');
        var card = anchor && anchor.closest('.card-view, .card, .form-group');
        if (!card || !card.parentElement) return;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'bulkAbsentBtn';
        btn.className = 'action-btn btn-warning';
        btn.style.marginTop = '10px';
        btn.textContent = '🚫 تسجيل غياب جماعي للفصل';
        btn.onclick = openBulkAbsent;
        card.parentElement.insertBefore(btn, card.nextSibling);
    }

    window.openBulkAbsent = openBulkAbsent;
    if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', installBulkAbsentButton_);
    else
        installBulkAbsentButton_();
})();
