import { canListWafdeenStudentNames } from './wafdeen_names.js';
import { listWafdeenRoster } from './wafdeen_admin.js';

export const DAILY_SESSION_SELECT = [
  'record_id',
  'data->_deleted',
  'data->>className',
  'data->>studentId',
  'data->>studentName',
  'data->>teacherUsername',
  'data->>dateISO',
  'data->>sessionType',
  'data->>attendanceStatus',
  'data->>attendanceReason',
  'data->>newLesson',
  'data->>newPagesCount',
  'data->>newTopicRecited',
  'data->>newErrors',
  'data->>newTashkeel',
  'data->>newRepetition',
  'data->>oldRevision',
  'data->>oldPagesCount',
  'data->>oldTopicRecited',
  'data->>oldErrors',
  'data->>oldTashkeel',
  'data->>oldRepetition',
  'data->>recitation',
  'data->>recitationPagesCount',
  'data->>recitationTopicRecited',
  'data->>recitationErrors',
  'data->>recitationTashkeel',
  'data->>recitationRepetition',
  'data->>total',
  'data->>quranSessionTimeSeconds',
  'data->quranSessionTimeByType',
  'data->>newLessonTimeSeconds',
  'data->>oldRevisionTimeSeconds',
  'data->>recitationTimeSeconds'
].join(',');

export const REPORT_DAILY_SESSION_SELECT = [
  'data->_deleted',
  'data->>studentId',
  'data->>studentName',
  'data->>teacherUsername',
  'data->>dateISO',
  'data->>sessionType',
  'data->>quranSessionTimeSeconds',
  'data->quranSessionTimeByType',
  'data->>newLessonTimeSeconds',
  'data->>oldRevisionTimeSeconds',
  'data->>recitationTimeSeconds'
].join(',');

export const USAGE_SESSION_SELECT = [
  'record_id', 'updated_at',
  'data->_deleted',
  'data->>studentId',
  'data->>studentName',
  'data->>teacherUsername',
  'data->>dateISO',
  'data->>category',
  'data->>type',
  'data->>subject',
  'data->>quranGradeType',
  'data->>seconds',
  'data->>sessionSeconds'
].join(',');

const STUDENT_SELECT = 'data->_deleted,data->>studentId,data->>studentName';
const DAILY_SAFE_FIELDS = Object.freeze([
  'className', 'studentId', 'studentName', 'teacherUsername', 'dateISO', 'sessionType', 'attendanceStatus',
  'attendanceReason',
  'newLesson', 'newPagesCount', 'newTopicRecited', 'newErrors', 'newTashkeel', 'newRepetition',
  'oldRevision', 'oldPagesCount', 'oldTopicRecited', 'oldErrors', 'oldTashkeel', 'oldRepetition',
  'recitation', 'recitationPagesCount', 'recitationTopicRecited', 'recitationErrors', 'recitationTashkeel', 'recitationRepetition', 'total',
  'quranSessionTimeSeconds', 'quranSessionTimeByType',
  'newLessonTimeSeconds', 'oldRevisionTimeSeconds', 'recitationTimeSeconds'
]);
const REPORT_DAILY_SAFE_FIELDS = Object.freeze([
  'studentId', 'studentName', 'teacherUsername', 'dateISO', 'sessionType',
  'quranSessionTimeSeconds', 'quranSessionTimeByType',
  'newLessonTimeSeconds', 'oldRevisionTimeSeconds', 'recitationTimeSeconds'
]);
const USAGE_SAFE_FIELDS = Object.freeze([
  'record_id', 'updated_at', 'studentId', 'studentName', 'teacherUsername', 'dateISO', 'category', 'type', 'subject', 'quranGradeType', 'seconds', 'sessionSeconds'
]);
const DAILY_DUPLICATE_SELECT = [
  'data->>sessionType',
  'data->quranSessionTimeByType',
  'data->>newLessonTimeSeconds',
  'data->>oldRevisionTimeSeconds',
  'data->>recitationTimeSeconds'
].join(',');
const USAGE_DUPLICATE_SELECT = 'data->>type,data->>quranGradeType';
const PAGE_SIZE = 1000;
const MAX_ROWS = 10000;
const TYPES = Object.freeze({
  new: {
    label: 'الجديد',
    scoreField: 'newLesson',
    pagesField: 'newPagesCount',
    topicField: 'newTopicRecited',
    counterPrefix: 'new',
    timeField: 'newLessonTimeSeconds'
  },
  old: {
    label: 'الماضي',
    scoreField: 'oldRevision',
    pagesField: 'oldPagesCount',
    topicField: 'oldTopicRecited',
    counterPrefix: 'old',
    timeField: 'oldRevisionTimeSeconds'
  },
  recitation: {
    label: 'التلاوة',
    scoreField: 'recitation',
    pagesField: 'recitationPagesCount',
    topicField: 'recitationTopicRecited',
    counterPrefix: 'recitation',
    timeField: 'recitationTimeSeconds'
  }
});

function allowed(user, isAdmin) {
  return canListWafdeenStudentNames(user, isAdmin);
}

function scopes(user, isAdmin) {
  return isAdmin(user) ? ['all'] : ['owner', 'guestClass'];
}

function applyScope(query, scope, user) {
  if (scope === 'owner') return query.eq('data->>teacherUsername', String(user.username || ''));
  if (scope === 'guestClass') return query.eq('data->>className', 'الوافدين');
  return query;
}

function dedupeProjectedRows(rows) {
  const seen = new Set();
  return rows.filter((row) => {
    const key = JSON.stringify(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function keepOnly(row, fields) {
  const safe = {};
  for (const field of fields) if (Object.prototype.hasOwnProperty.call(row || {}, field)) safe[field] = row[field];
  return safe;
}

function isDeleted(row) {
  const value = row?._deleted;
  return value === true || value === 1 || ['true', '1', 'yes'].includes(String(value ?? '').trim().toLowerCase());
}

function keepOnlyQuranTimes(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const safe = {};
  for (const label of ['الجديد', 'الماضي', 'التلاوة']) {
    const seconds = Number(value[label]);
    if (Object.prototype.hasOwnProperty.call(value, label) && Number.isFinite(seconds) && seconds >= 0) safe[label] = seconds;
  }
  return safe;
}

async function readCollection(db, collection, projection, user, isAdmin, filters = []) {
  const output = [];
  for (const scope of scopes(user, isAdmin)) {
    for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
      let query = db.from('majd_records').select(projection).eq('collection', collection);
      for (const filter of filters) {
        const [field, operator, value] = filter.length === 3 ? filter : [filter[0], 'eq', filter[1]];
        if (!['eq', 'gte', 'lte'].includes(operator)) throw new Error('UNSUPPORTED_SESSION_FILTER');
        query = query[operator](field, value);
      }
      query = applyScope(query, scope, user)
        .order('data->>dateISO', { ascending: true })
        .order('updated_at', { ascending: true })
        .range(from, Math.min(from + PAGE_SIZE - 1, MAX_ROWS - 1));
      const { data, error } = await query;
      if (error) throw error;
      const page = data || [];
      output.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
  }
  return dedupeProjectedRows(output);
}

async function findKnownStudent(db, user, isAdmin, studentId, studentName) {
  for (const scope of scopes(user, isAdmin)) {
    let query = db.from('majd_records')
      .select(STUDENT_SELECT)
      .eq('collection', 'wafdeenDailyRecords')
      .eq('data->>studentId', studentId)
      .eq('data->>studentName', studentName);
    query = applyScope(query, scope, user).limit(1);
    const { data, error } = await query;
    if (error) throw error;
    if ((data || []).some((row) => String(row.studentId || '') === studentId && String(row.studentName || '') === studentName)) return true;
  }
  const { data, error } = await db.from('majd_records')
    .select(STUDENT_SELECT)
    .eq('collection', 'wafdeenRoster')
    .eq('data->>studentId', studentId)
    .eq('data->>studentName', studentName)
    .limit(1);
  if (error) throw error;
  if ((data || []).some((row) => String(row.studentId || '') === studentId && String(row.studentName || '') === studentName)) return true;
  return false;
}

function normalizeType(value) {
  const text = String(value || '').trim();
  return ({ new: 'الجديد', newLesson: 'الجديد', old: 'الماضي', oldRevision: 'الماضي', recitation: 'التلاوة' })[text] || text;
}

function hasSavedType(rows, type, studentId, dateISO, collection) {
  for (const row of rows) {
    if (collection === 'wafdeenDailyRecords') {
      const sessionType = normalizeType(row.sessionType);
      const times = row.quranSessionTimeByType && typeof row.quranSessionTimeByType === 'object' ? row.quranSessionTimeByType : {};
      const typeTimeField = TYPES[type].timeField;
      if (sessionType === TYPES[type].label || Number(times[TYPES[type].label] || times[type] || 0) > 0 || Number(row[typeTimeField] || 0) > 0) return true;
    } else if (normalizeType(row.quranGradeType || row.type) === TYPES[type].label) {
      return true;
    }
  }
  return false;
}

function dateIsValid(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function boundedInteger(value, max) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= max ? number : null;
}

function reportDateRange(month) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(month || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  return {
    start: new Date(Date.UTC(year, monthNumber - 1, 15)).toISOString().slice(0, 10),
    end: new Date(Date.UTC(year, monthNumber, 14)).toISOString().slice(0, 10)
  };
}

export async function listWafdeenSessionData(db, user, isAdmin, options = {}) {
  if (!allowed(user, isAdmin)) return { status: 403, error: 'FORBIDDEN' };
  const purpose = String(options?.purpose || 'daily');
  if (!['daily', 'report'].includes(purpose)) return { status: 400, error: 'INVALID_SESSION_READ_PURPOSE' };
  if (purpose === 'report' && !isAdmin(user)) return { status: 403, error: 'FORBIDDEN' };
  const range = purpose === 'report' ? reportDateRange(options?.month) : null;
  if (purpose === 'report' && !range) return { status: 400, error: 'INVALID_REPORT_MONTH' };
  const dateISO = String(options?.dateISO || '').trim();
  if (purpose === 'daily' && dateISO && !dateIsValid(dateISO)) return { status: 400, error: 'INVALID_SESSION_DATE' };
  const startDateISO = String(options?.startDateISO || '').trim();
  const endDateISO = String(options?.endDateISO || '').trim();
  const rangeDays = startDateISO && dateIsValid(startDateISO) && dateIsValid(endDateISO)
    ? (Date.parse(`${endDateISO}T00:00:00.000Z`) - Date.parse(`${startDateISO}T00:00:00.000Z`)) / 86400000
    : null;
  if (purpose === 'daily' && (!!startDateISO !== !!endDateISO || (startDateISO && (!dateIsValid(startDateISO) || !dateIsValid(endDateISO) || startDateISO > endDateISO || rangeDays > 35)))) {
    return { status: 400, error: 'INVALID_SESSION_DATE_RANGE' };
  }
  const filters = range
    ? [['data->>dateISO', 'gte', range.start], ['data->>dateISO', 'lte', range.end]]
    : dateISO ? [['data->>dateISO', dateISO]]
      : startDateISO ? [['data->>dateISO', 'gte', startDateISO], ['data->>dateISO', 'lte', endDateISO]] : [];
  const dailyProjection = purpose === 'report' ? REPORT_DAILY_SESSION_SELECT : DAILY_SESSION_SELECT;
  const dailySafeFields = purpose === 'report' ? REPORT_DAILY_SAFE_FIELDS : DAILY_SAFE_FIELDS;
  const dailyPromise = readCollection(db, 'wafdeenDailyRecords', dailyProjection, user, isAdmin, filters);
  const usagePromise = purpose === 'report' || purpose === 'daily'
    ? readCollection(db, 'wafdeenUsage', USAGE_SESSION_SELECT, user, isAdmin, filters)
    : Promise.resolve([]);
  const rosterPromise = purpose === 'daily'
    ? listWafdeenRoster(db, user, isAdmin)
    : Promise.resolve({ status: 200, students: [] });
  const needsHistoricalNames = purpose === 'daily' && Boolean(dateISO || startDateISO);
  const historicalNamesPromise = needsHistoricalNames
    ? readCollection(db, 'wafdeenDailyRecords', STUDENT_SELECT, user, isAdmin)
    : Promise.resolve([]);
  const [dailyRows, usageRows, rosterResult, historicalNameRows] = await Promise.all([dailyPromise, usagePromise, rosterPromise, historicalNamesPromise]);
  if (rosterResult.status !== 200) return { status: rosterResult.status, error: rosterResult.error };
  const dailySessions = dailyRows.filter((row) => !isDeleted(row)).map((row) => {
    const safe = keepOnly(row, dailySafeFields);
    if (Object.prototype.hasOwnProperty.call(safe, 'quranSessionTimeByType')) safe.quranSessionTimeByType = keepOnlyQuranTimes(safe.quranSessionTimeByType);
    return safe;
  });
  const usageByType = new Map();
  for (const row of usageRows.filter((item) => !isDeleted(item))) {
    const safe = keepOnly(row, USAGE_SAFE_FIELDS);
    if (safe.category !== 'quran') {
      usageByType.set(String(safe.record_id || `${safe.studentId}|${safe.dateISO}|${safe.type}`), safe);
      continue;
    }
    const gradeType = normalizeType(safe.quranGradeType || safe.type) || 'quran';
    const key = `${safe.studentId}|${safe.dateISO}|quran|${gradeType}`;
    const current = usageByType.get(key);
    if (!current || String(safe.updated_at || '') >= String(current.updated_at || '')) usageByType.set(key, safe);
  }
  const usage = [...usageByType.values()];
  const studentsById = new Map();
  if (purpose === 'daily') {
    const archivedStudentIds = new Set((rosterResult.archivedStudentIds || []).map((id) => String(id)));
    for (const row of rosterResult.students) {
      const studentId = String(row.studentId || '').trim();
      const studentName = String(row.studentName || '').trim();
      if (studentId && studentName && !archivedStudentIds.has(studentId) && !studentsById.has(studentId)) studentsById.set(studentId, { studentId, studentName, groupName: String(row.groupName || '') });
    }
    const studentNameRows = needsHistoricalNames ? historicalNameRows.filter((row) => !isDeleted(row)) : dailySessions;
    for (const row of studentNameRows) {
      const studentId = String(row.studentId || '').trim();
      const studentName = String(row.studentName || '').trim();
      if (studentId && studentName && !archivedStudentIds.has(studentId) && !studentsById.has(studentId)) studentsById.set(studentId, { studentId, studentName });
    }
  }
  return { status: 200, students: [...studentsById.values()], archivedStudentIds: rosterResult.archivedStudentIds || [], dailySessions, usage };
}

async function isArchivedRosterStudent(db, studentId) {
  const { data, error } = await db.from('majd_records')
    .select('record_id,data->_deleted')
    .eq('collection', 'wafdeenRoster')
    .eq('data->>studentId', studentId)
    .limit(1);
  if (error) throw error;
  return (data || []).some((row) => isDeleted(row));
}

function sessionRecordId(studentId, dateISO, gradeType) {
  return `wafdeen_${encodeURIComponent(studentId)}_${dateISO}_${gradeType}`;
}

export async function createWafdeenSession(db, user, isAdmin, input) {
  if (!allowed(user, isAdmin)) return { status: 403, error: 'FORBIDDEN' };
  const session = input && typeof input === 'object' ? input : {};
  const studentId = String(session.studentId || '').trim();
  const studentName = String(session.studentName || '').trim();
  const dateISO = String(session.dateISO || '').trim();
  const gradeType = String(session.gradeType || '').trim();
  const type = TYPES[gradeType];
  const pages = String(session.pages || '').trim();
  const topic = String(session.topic || '').trim();
  const errors = boundedInteger(session.errors, 1000);
  const tashkeel = boundedInteger(session.tashkeel, 1000);
  const repetition = boundedInteger(session.repetition, 1000);
  const sessionSeconds = boundedInteger(session.sessionSeconds, 7200);
  if (!studentId || studentId.length > 128 || !studentName || studentName.length > 200 || !dateIsValid(dateISO) || !type || !pages || pages.length > 100 || !topic || topic.length > 300 || errors === null || tashkeel === null || repetition === null || sessionSeconds === null || sessionSeconds < 1) {
    return { status: 400, error: 'INVALID_SESSION' };
  }

  if (!await findKnownStudent(db, user, isAdmin, studentId, studentName)) {
    return { status: 404, error: 'STUDENT_NOT_AVAILABLE' };
  }

  const duplicateFilters = [['data->>studentId', studentId], ['data->>dateISO', dateISO]];
  const [dailyRows, usageRows] = await Promise.all([
    readCollection(db, 'wafdeenDailyRecords', DAILY_DUPLICATE_SELECT, user, isAdmin, duplicateFilters),
    readCollection(db, 'wafdeenUsage', USAGE_DUPLICATE_SELECT, user, isAdmin, duplicateFilters)
  ]);
  if (hasSavedType(dailyRows, gradeType, studentId, dateISO, 'wafdeenDailyRecords') || hasSavedType(usageRows, gradeType, studentId, dateISO, 'wafdeenUsage')) {
    return { status: 409, error: 'SESSION_ALREADY_EXISTS' };
  }

  const score = Math.max(0, Math.round((10 - errors - tashkeel * 0.5 - repetition * 0.25) * 100) / 100);
  const teacherUsername = String(user.username || '').trim();
  const encodedStudentId = encodeURIComponent(studentId);
  const recordId = `wafdeen_${encodedStudentId}_${dateISO}_${gradeType}`;
  const usageId = `wafdeen_usage_${encodedStudentId}_${dateISO}_${gradeType}`;
  const now = new Date().toISOString();
  const times = { الجديد: 0, الماضي: 0, التلاوة: 0, [type.label]: sessionSeconds };
  const dailyRecord = {
    id: recordId,
    recordId,
    className: 'الوافدين',
    teacherUsername,
    studentId,
    studentName,
    dateISO,
    sessionType: gradeType,
    attendanceStatus: 'present',
    isAbsent: false,
    status: 'present',
    quranSessionTimeSeconds: sessionSeconds,
    quranSessionTimeByType: times,
    [type.scoreField]: score,
    [type.pagesField]: pages,
    [type.topicField]: topic,
    [`${type.counterPrefix}Errors`]: errors,
    [`${type.counterPrefix}Tashkeel`]: tashkeel,
    [`${type.counterPrefix}Repetition`]: repetition,
    [type.timeField]: sessionSeconds,
    _dailyTypeSaved: { [type.label]: true },
    total: score,
    savedAt: now,
    updatedAt: now
  };
  const usageRecord = {
    id: usageId,
    className: 'الوافدين',
    teacherUsername,
    studentId,
    studentName,
    category: 'quran',
    subject: 'القرآن الكريم',
    type: type.label,
    quranSession: true,
    quranGradeType: type.label,
    seconds: sessionSeconds,
    sessionSeconds,
    dateISO,
    sessionMaxSeconds: 7200,
    completedInTwoHours: sessionSeconds >= 7200,
    updatedAt: now
  };

  const { error } = await db.from('majd_records').insert([
    { collection: 'wafdeenDailyRecords', record_id: recordId, data: dailyRecord, updated_by: teacherUsername, updated_at: now },
    { collection: 'wafdeenUsage', record_id: usageId, data: usageRecord, updated_by: teacherUsername, updated_at: now }
  ]);
  if (error?.code === '23505') return { status: 409, error: 'SESSION_ALREADY_EXISTS' };
  if (error) throw error;
  return { status: 201, ok: true };
}

export async function saveWafdeenSession(db, user, isAdmin, input) {
  if (!allowed(user, isAdmin)) return { status: 403, error: 'FORBIDDEN' };
  if (user?.account_type === 'wafdeen_student') return { status: 403, error: 'FORBIDDEN' };
  const session = input && typeof input === 'object' ? input : {};
  const studentId = String(session.studentId || '').trim();
  const studentName = String(session.studentName || '').trim();
  const dateISO = String(session.dateISO || '').trim();
  const gradeType = String(session.gradeType || '').trim();
  const type = TYPES[gradeType];
  const pages = String(session.pages || '').trim();
  const topic = String(session.topic || '').trim();
  const errors = boundedInteger(session.errors, 1000);
  const tashkeel = boundedInteger(session.tashkeel, 1000);
  const repetition = boundedInteger(session.repetition, 1000);
  const sessionSeconds = boundedInteger(session.sessionSeconds, 7200);
  if (!studentId || studentId.length > 128 || !studentName || studentName.length > 200 || !dateIsValid(dateISO) || !type || !pages || pages.length > 100 || !topic || topic.length > 300 || errors === null || tashkeel === null || repetition === null || sessionSeconds === null || sessionSeconds < 1) {
    return { status: 400, error: 'INVALID_SESSION' };
  }
  if (!await findKnownStudent(db, user, isAdmin, studentId, studentName) || await isArchivedRosterStudent(db, studentId)) return { status: 404, error: 'STUDENT_NOT_AVAILABLE' };

  const score = Math.max(0, Math.round((10 - errors - tashkeel * 0.5 - repetition * 0.25) * 100) / 100);
  const teacherUsername = String(user.username || '').trim();
  const encodedStudentId = encodeURIComponent(studentId);
  const recordId = sessionRecordId(studentId, dateISO, gradeType);
  const usageId = `wafdeen_usage_${encodedStudentId}_${dateISO}_${gradeType}`;
  const now = new Date().toISOString();
  const [existingDaily, existingUsage] = await Promise.all([
    db.from('majd_records').select('data->>teacherUsername').eq('collection', 'wafdeenDailyRecords').eq('record_id', recordId).limit(1),
    db.from('majd_records').select('data->>teacherUsername').eq('collection', 'wafdeenUsage').eq('record_id', usageId).limit(1)
  ]);
  if (existingDaily.error) throw existingDaily.error;
  if (existingUsage.error) throw existingUsage.error;
  const owners = [existingDaily.data?.[0]?.teacherUsername, existingUsage.data?.[0]?.teacherUsername]
    .map((value) => String(value || '').trim()).filter(Boolean);
  if (owners.some((owner) => owner !== teacherUsername) && !isAdmin(user)) return { status: 403, error: 'SESSION_OWNED_BY_ANOTHER_TEACHER' };
  const times = { الجديد: 0, الماضي: 0, التلاوة: 0, [type.label]: sessionSeconds };
  const dailyRecord = {
    id: recordId, recordId, className: 'الوافدين', teacherUsername, studentId, studentName, dateISO,
    sessionType: gradeType, attendanceStatus: 'present', isAbsent: false, status: 'present',
    quranSessionTimeSeconds: sessionSeconds, quranSessionTimeByType: times,
    [type.scoreField]: score, [type.pagesField]: pages, [type.topicField]: topic,
    [`${type.counterPrefix}Errors`]: errors, [`${type.counterPrefix}Tashkeel`]: tashkeel,
    [`${type.counterPrefix}Repetition`]: repetition, [type.timeField]: sessionSeconds,
    _dailyTypeSaved: { [type.label]: true }, total: score, updatedAt: now
  };
  const usageRecord = {
    id: usageId, className: 'الوافدين', teacherUsername, studentId, studentName,
    category: 'quran', subject: 'القرآن الكريم', type: type.label, quranSession: true,
    quranGradeType: type.label, seconds: sessionSeconds, sessionSeconds, dateISO,
    sessionMaxSeconds: 7200, completedInTwoHours: sessionSeconds >= 7200, updatedAt: now
  };
  const { error } = await db.from('majd_records').upsert([
    { collection: 'wafdeenDailyRecords', record_id: recordId, data: dailyRecord, updated_by: teacherUsername, updated_at: now },
    { collection: 'wafdeenUsage', record_id: usageId, data: usageRecord, updated_by: teacherUsername, updated_at: now }
  ], { onConflict: 'collection,record_id' });
  if (error) throw error;
  return { status: 200, ok: true, session: dailyRecord };
}

export async function saveWafdeenEducationSession(db, user, isAdmin, input) {
  if (!allowed(user, isAdmin) || user?.account_type === 'wafdeen_student') return { status: 403, error: 'FORBIDDEN' };
  const session = input && typeof input === 'object' ? input : {};
  const studentId = String(session.studentId || '').trim();
  const studentName = String(session.studentName || '').trim();
  const dateISO = String(session.dateISO || '').trim();
  const subject = String(session.subject || '').trim();
  const seconds = boundedInteger(session.seconds, 28800);
  const eventId = String(session.eventId || '').trim();
  const validSubjects = new Set(['فقه', 'حديث', 'منطق', 'اللغة العربية']);
  if (!studentId || studentId.length > 128 || !studentName || studentName.length > 200 || !dateIsValid(dateISO) || !validSubjects.has(subject) || seconds === null || seconds < 1 || !/^[A-Za-z0-9_-]{8,120}$/.test(eventId)) {
    return { status: 400, error: 'INVALID_EDUCATION_SESSION' };
  }
  if (!await findKnownStudent(db, user, isAdmin, studentId, studentName) || await isArchivedRosterStudent(db, studentId)) return { status: 404, error: 'STUDENT_NOT_AVAILABLE' };
  const teacherUsername = String(user.username || '').trim();
  const recordId = `wafdeen_education_${encodeURIComponent(eventId)}`;
  const now = new Date().toISOString();
  const data = { id: recordId, className: 'الوافدين', teacherUsername, studentId, studentName, category: 'educational', type: subject, subject, seconds, dateISO, updatedAt: now };
  const { error } = await db.from('majd_records').upsert({ collection: 'wafdeenUsage', record_id: recordId, data, updated_by: teacherUsername, updated_at: now }, { onConflict: 'collection,record_id' });
  if (error) throw error;
  return { status: 200, ok: true, usage: { subject, dateISO, seconds } };
}

export async function saveWafdeenAttendance(db, user, isAdmin, input) {
  if (!allowed(user, isAdmin) || user?.account_type === 'wafdeen_student') return { status: 403, error: 'FORBIDDEN' };
  const attendance = input && typeof input === 'object' ? input : {};
  const studentId = String(attendance.studentId || '').trim();
  const studentName = String(attendance.studentName || '').trim();
  const dateISO = String(attendance.dateISO || '').trim();
  const status = String(attendance.status || '').trim();
  const reason = String(attendance.reason || '').trim();
  if (!studentId || studentId.length > 128 || !studentName || studentName.length > 200 || !dateIsValid(dateISO) || !['present', 'absent'].includes(status) || reason.length > 500 || (status === 'present' && reason)) {
    return { status: 400, error: 'INVALID_ATTENDANCE' };
  }
  if (!await findKnownStudent(db, user, isAdmin, studentId, studentName) || await isArchivedRosterStudent(db, studentId)) return { status: 404, error: 'STUDENT_NOT_AVAILABLE' };
  const teacherUsername = String(user.username || '').trim();
  const recordId = `wafdeen_attendance_${encodeURIComponent(studentId)}_${dateISO}`;
  const { data: existing, error: readError } = await db.from('majd_records').select('data').eq('collection', 'wafdeenDailyRecords').eq('record_id', recordId).maybeSingle();
  if (readError) throw readError;
  const previous = existing?.data || {};
  if (previous.teacherUsername && previous.teacherUsername !== teacherUsername && !isAdmin(user)) return { status: 403, error: 'SESSION_OWNED_BY_ANOTHER_TEACHER' };
  const now = new Date().toISOString();
  const record = { ...previous, id: recordId, recordId, className: 'الوافدين', studentId, studentName, teacherUsername, dateISO, attendanceStatus: status, isAbsent: status === 'absent', status, attendanceReason: status === 'absent' ? reason : '', updatedAt: now };
  const { error } = await db.from('majd_records').upsert({ collection: 'wafdeenDailyRecords', record_id: recordId, data: record, updated_by: teacherUsername, updated_at: now }, { onConflict: 'collection,record_id' });
  if (error) throw error;
  return { status: 200, ok: true, record };
}

export async function importWafdeenReport(db, user, isAdmin, input) {
  if (!isAdmin(user)) return { status: 403, error: 'FORBIDDEN' };
  const rows = Array.isArray(input) ? input : [];
  if (!rows.length || rows.length > 300) return { status: 400, error: 'INVALID_IMPORT_SIZE' };
  const validSubjects = new Set(['فقه', 'حديث', 'منطق', 'اللغة العربية']);
  const normalized = [];
  for (const row of rows) {
    const dateISO = String(row?.dateISO || '').trim();
    const category = String(row?.category || '').trim();
    const teacherUsername = String(row?.teacherUsername || '').trim();
    const studentId = String(row?.studentId || '').trim();
    const studentName = String(row?.studentName || '').trim();
    const subject = String(row?.subject || row?.type || '').trim();
    const seconds = boundedInteger(row?.seconds, 28800);
    if (!dateIsValid(dateISO) || !['quran', 'educational'].includes(category) || !teacherUsername || teacherUsername.length > 120 || !studentId || studentId.length > 128 || !studentName || studentName.length > 200 || seconds === null || seconds < 1 || (category === 'educational' && !validSubjects.has(subject)) || (category === 'quran' && !['الجديد', 'الماضي', 'التلاوة'].includes(String(row?.quranGradeType || subject)))) return { status: 400, error: 'INVALID_REPORT_ROW' };
    if (!await findKnownStudent(db, user, isAdmin, studentId, studentName)) return { status: 404, error: 'STUDENT_NOT_AVAILABLE' };
    normalized.push({ dateISO, category, teacherUsername, studentId, studentName, subject, seconds, quranGradeType: category === 'quran' ? String(row?.quranGradeType || subject) : '' });
  }
  const now = new Date().toISOString();
  const records = normalized.map((row) => {
    const id = `wafdeen_import_${crypto.randomUUID()}`;
    const data = { id, className: 'الوافدين', ...row, type: row.subject, sessionSeconds: row.seconds, imported: true, updatedAt: now };
    return { collection: 'wafdeenUsage', record_id: id, data, updated_by: String(user.username || ''), updated_at: now };
  });
  const { error } = await db.from('majd_records').insert(records);
  if (error) throw error;
  return { status: 200, imported: records.length };
}

export async function clearWafdeenReport(db, user, isAdmin, startDateISO, endDateISO) {
  if (!isAdmin(user)) return { status: 403, error: 'FORBIDDEN' };
  const start = String(startDateISO || '').trim(); const end = String(endDateISO || '').trim();
  const days = (Date.parse(`${end}T00:00:00.000Z`) - Date.parse(`${start}T00:00:00.000Z`)) / 86400000;
  if (!dateIsValid(start) || !dateIsValid(end) || start > end || days > 35) return { status: 400, error: 'INVALID_REPORT_RANGE' };
  const { data, error } = await db.from('majd_records').select('record_id,data')
    .eq('collection', 'wafdeenUsage').gte('data->>dateISO', start).lte('data->>dateISO', end).limit(10000);
  if (error) throw error;
  const now = new Date().toISOString();
  const rows = (data || []).filter((row) => !isDeleted(row.data)).map((row) => ({
    collection: 'wafdeenUsage', record_id: row.record_id,
    data: { ...(row.data || {}), _deleted: true, deletedAt: now, deletedBy: String(user.username || '') },
    updated_by: String(user.username || ''), updated_at: now
  }));
  if (rows.length) {
    const { error: writeError } = await db.from('majd_records').upsert(rows, { onConflict: 'collection,record_id' });
    if (writeError) throw writeError;
  }
  return { status: 200, deleted: rows.length };
}
