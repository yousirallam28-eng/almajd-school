import { canListWafdeenStudentNames } from './wafdeen_names.js';

const PAGE_SIZE = 1000;
const MAX_ROWS = 10000;
const STUDENT_SELECT = 'data->>studentName';
const ROSTER_SELECT = 'record_id,data->_deleted,data->>studentId,data->>studentName,data->>groupName';
const TEACHER_SELECT = 'id,username,profile->>assignedClass,profile->>center,profile->>canWafdeen,profile->>role';
const ALLOWED_CLASSES = new Set([
  'تمهيدي', 'أولى - أولاد', 'أولى - بنات', 'ثانية - أولاد', 'ثانية - بنات',
  'ثالثة - أولاد', 'ثالثة - بنات', 'رابعة - أولاد', 'رابعة - بنات',
  'خامسة - أولاد', 'خامسة - بنات', 'أولى شرعي'
]);
const ALLOWED_CENTERS = new Set(['رئيسي', 'مساعد']);

function normalizedName(value) {
  return String(value || '').trim().normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('ar');
}
function canReadWafdeen(user, isAdmin) {
  return typeof isAdmin === 'function' && isAdmin(user) || canListWafdeenStudentNames(user, isAdmin);
}
function isDuplicateError(error) {
  return error?.code === '23505' || /duplicate key/i.test(String(error?.message || ''));
}
async function readStudentNames(db, collection) {
  const names = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    const { data, error } = await db.from('majd_records')
      .select(STUDENT_SELECT)
      .eq('collection', collection)
      .order(STUDENT_SELECT, { ascending: true })
      .range(from, Math.min(from + PAGE_SIZE - 1, MAX_ROWS - 1));
    if (error) throw error;
    const page = data || [];
    names.push(...page.map((row) => String(row?.studentName || '').trim()).filter(Boolean));
    if (page.length < PAGE_SIZE) break;
  }
  return names;
}
function teacherView(row) {
  return {
    id: String(row?.id || ''),
    username: String(row?.username || ''),
    assignedClass: String(row?.assignedClass || ''),
    center: String(row?.center || ''),
    canWafdeen: row?.canWafdeen === true || row?.canWafdeen === 1 || String(row?.canWafdeen || '').toLowerCase() === 'true' || String(row?.canWafdeen || '') === '1'
  };
}

export async function listWafdeenRoster(db, user, isAdmin) {
  if (!canReadWafdeen(user, isAdmin)) return { status: 403, error: 'FORBIDDEN' };
  const students = [];
  const archivedStudentIds = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    const { data, error } = await db.from('majd_records')
      .select(ROSTER_SELECT)
      .eq('collection', 'wafdeenRoster')
      .order('record_id', { ascending: true })
      .range(from, Math.min(from + PAGE_SIZE - 1, MAX_ROWS - 1));
    if (error) throw error;
    const page = data || [];
    for (const row of page) {
      const studentId = String(row?.studentId || row?.record_id || '').trim();
      const studentName = String(row?.studentName || '').trim();
      if (!studentId || !studentName) continue;
      if (row?._deleted === true || row?._deleted === 1 || ['true', '1', 'yes'].includes(String(row?._deleted ?? '').trim().toLowerCase())) {
        archivedStudentIds.push(studentId);
        continue;
      }
      students.push({ studentId, studentName, groupName: String(row?.groupName || '') });
    }
    if (page.length < PAGE_SIZE) break;
  }
  return { status: 200, students, archivedStudentIds };
}

export async function createWafdeenStudent(db, user, isAdmin, input) {
  if (typeof isAdmin !== 'function' || !isAdmin(user)) return { status: 403, error: 'FORBIDDEN' };
  const studentName = String(input?.studentName || '').trim().replace(/\s+/g, ' ');
  const groupName = String(input?.groupName || '').trim().replace(/\s+/g, ' ');
  if (!studentName || studentName.length > 200 || /[\u0000-\u001f\u007f]/.test(studentName) || groupName.length > 100 || /[\u0000-\u001f\u007f]/.test(groupName)) {
    return { status: 400, error: 'INVALID_STUDENT_NAME' };
  }
  const duplicateKey = normalizedName(studentName);
  const [rosterNames, sessionNames] = await Promise.all([
    readStudentNames(db, 'wafdeenRoster'),
    readStudentNames(db, 'wafdeenDailyRecords')
  ]);
  if ([...rosterNames, ...sessionNames].some((name) => normalizedName(name) === duplicateKey)) {
    return { status: 409, error: 'STUDENT_ALREADY_EXISTS' };
  }
  const studentId = `wafdeen_roster_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const record = {
    collection: 'wafdeenRoster',
    record_id: studentId,
    data: { studentId, studentName, groupName, className: 'الوافدين', createdAt: now, createdBy: String(user?.username || '') },
    updated_by: String(user?.username || ''),
    updated_at: now
  };
  const { error } = await db.from('majd_records').insert(record);
  if (error) {
    if (isDuplicateError(error)) return { status: 409, error: 'STUDENT_ALREADY_EXISTS' };
    throw error;
  }
  return { status: 201, student: { id: studentId, studentId, studentName, groupName, className: 'الوافدين' } };
}

export async function updateWafdeenStudent(db, user, isAdmin, input) {
  if (typeof isAdmin !== 'function' || !isAdmin(user)) return { status: 403, error: 'FORBIDDEN' };
  const id = String(input?.studentId || '').trim();
  const studentName = String(input?.studentName || '').trim().replace(/\s+/g, ' ');
  const groupName = String(input?.groupName || '').trim().replace(/\s+/g, ' ');
  if (!/^wafdeen_roster_[A-Za-z0-9-]{16,64}$/.test(id) || !studentName || studentName.length > 200 || groupName.length > 100 || /[\u0000-\u001f\u007f]/.test(studentName + groupName)) return { status: 400, error: 'INVALID_STUDENT_DETAILS' };
  const { data: row, error } = await db.from('majd_records').select('record_id,data').eq('collection', 'wafdeenRoster').eq('record_id', id).maybeSingle();
  if (error) throw error;
  if (!row || row.data?._deleted) return { status: 404, error: 'STUDENT_NOT_FOUND' };
  const [rosterNames, sessionNames] = await Promise.all([readStudentNames(db, 'wafdeenRoster'), readStudentNames(db, 'wafdeenDailyRecords')]);
  const duplicate = [...rosterNames, ...sessionNames].some((name) => normalizedName(name) === normalizedName(studentName) && normalizedName(name) !== normalizedName(row.data?.studentName));
  if (duplicate) return { status: 409, error: 'STUDENT_ALREADY_EXISTS' };
  const now = new Date().toISOString();
  const data = { ...row.data, studentId: id, studentName, groupName, className: 'الوافدين', updatedAt: now };
  const { error: writeError } = await db.from('majd_records').upsert({ collection: 'wafdeenRoster', record_id: id, data, updated_by: String(user?.username || ''), updated_at: now }, { onConflict: 'collection,record_id' });
  if (writeError) throw writeError;
  return { status: 200, student: { studentId: id, studentName, groupName } };
}

export async function archiveWafdeenStudent(db, user, isAdmin, studentId) {
  if (typeof isAdmin !== 'function' || !isAdmin(user)) return { status: 403, error: 'FORBIDDEN' };
  const id = String(studentId || '').trim();
  if (!/^wafdeen_roster_[A-Za-z0-9-]{16,64}$/.test(id)) return { status: 400, error: 'INVALID_STUDENT_ID' };
  const { data: row, error: readError } = await db.from('majd_records')
    .select('record_id,data').eq('collection', 'wafdeenRoster').eq('record_id', id).maybeSingle();
  if (readError) throw readError;
  if (!row) return { status: 404, error: 'STUDENT_NOT_FOUND' };
  const now = new Date().toISOString();
  const data = { ...(row.data || {}), _deleted: true, deletedAt: now, deletedBy: String(user?.username || '') };
  const { error } = await db.from('majd_records').upsert({
    collection: 'wafdeenRoster', record_id: id, data,
    updated_by: String(user?.username || ''), updated_at: now
  }, { onConflict: 'collection,record_id' });
  if (error) throw error;
  return { status: 200, ok: true };
}

export async function listWafdeenTeachers(db, user, isAdmin) {
  if (typeof isAdmin !== 'function' || !isAdmin(user)) return { status: 403, error: 'FORBIDDEN' };
  const base = () => db.from('majd_accounts')
    .select(TEACHER_SELECT)
    .eq('account_type', 'staff')
    .eq('is_active', true)
    .order('username_norm', { ascending: true })
    .limit(1500);
  const [grantedTrue, grantedOne] = await Promise.all([
    base().eq('profile->>canWafdeen', 'true'),
    base().eq('profile->>canWafdeen', '1')
  ]);
  for (const result of [grantedTrue, grantedOne]) if (result.error) throw result.error;
  const seen = new Set();
  const teachers = [];
  for (const row of [...(grantedTrue.data || []), ...(grantedOne.data || [])]) {
    if (String(row?.username || '').trim().toLowerCase() === 'admin' || String(row?.role || '').trim().toLowerCase() === 'admin') continue;
    const teacher = teacherView(row);
    if (!teacher.id || !teacher.username || !teacher.canWafdeen || seen.has(teacher.id)) continue;
    seen.add(teacher.id);
    teachers.push(teacher);
  }
  return { status: 200, teachers };
}

export async function archiveWafdeenTeacher(db, user, isAdmin, teacherId) {
  if (typeof isAdmin !== 'function' || !isAdmin(user)) return { status: 403, error: 'FORBIDDEN' };
  const id = String(teacherId || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { status: 400, error: 'INVALID_TEACHER_ID' };
  const { data: target, error: readError } = await db.from('majd_accounts')
    .select('id,username,username_norm,account_type,is_active,profile')
    .eq('id', id).maybeSingle();
  if (readError) throw readError;
  if (!target || target.account_type !== 'staff' || !target.is_active || isAdmin(target) || !teacherView({ ...target.profile, id: target.id, username: target.username }).canWafdeen) {
    return { status: 404, error: 'WAFDEEN_TEACHER_NOT_FOUND' };
  }
  const { data, error } = await db.from('majd_accounts')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('id', id).eq('account_type', 'staff').eq('is_active', true).select('id').maybeSingle();
  if (error) throw error;
  if (!data) return { status: 404, error: 'WAFDEEN_TEACHER_NOT_FOUND' };
  return { status: 200, ok: true };
}

export async function updateWafdeenTeacher(db, user, isAdmin, input, hashPassword) {
  if (typeof isAdmin !== 'function' || !isAdmin(user)) return { status: 403, error: 'FORBIDDEN' };
  const id = String(input?.teacherId || '').trim();
  const assignedClass = String(input?.assignedClass || '').trim();
  const center = String(input?.center || '').trim();
  const password = String(input?.password || '');
  if (!/^[0-9a-f-]{36}$/i.test(id) || !ALLOWED_CLASSES.has(assignedClass) || !ALLOWED_CENTERS.has(center) || (password && (password.length < 12 || password.length > 256))) return { status: 400, error: 'INVALID_TEACHER_DETAILS' };
  const { data: target, error } = await db.from('majd_accounts').select('id,username,account_type,is_active,profile').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!target || target.account_type !== 'staff' || !target.is_active || String(target.username || '').trim().toLowerCase() === 'admin' || String(target.profile?.role || '').trim().toLowerCase() === 'admin' || !teacherView({ ...target.profile, id: target.id, username: target.username }).canWafdeen) return { status: 404, error: 'WAFDEEN_TEACHER_NOT_FOUND' };
  const profile = { ...(target.profile || {}), assignedClass, center, canWafdeen: true };
  const updates = { profile, updated_at: new Date().toISOString() };
  if (password) {
    if (typeof hashPassword !== 'function') return { status: 500, error: 'SERVER_CONFIGURATION_MISSING' };
    const credentials = await hashPassword(password);
    Object.assign(updates, { password_salt: credentials.salt, password_hash: credentials.hash, password_change_required: true, failed_attempts: 0, locked_until: null });
  }
  const { error: writeError } = await db.from('majd_accounts').update(updates).eq('id', id).eq('is_active', true);
  if (writeError) throw writeError;
  return { status: 200, teacher: { id, username: target.username, assignedClass, center, canWafdeen: true } };
}

export async function createWafdeenTeacher(db, user, isAdmin, input, hashPassword) {
  if (typeof isAdmin !== 'function' || !isAdmin(user)) return { status: 403, error: 'FORBIDDEN' };
  const username = String(input?.username || '').trim();
  const usernameNorm = username.toLocaleLowerCase();
  const password = String(input?.password || '');
  const assignedClass = String(input?.assignedClass || '').trim();
  const center = String(input?.center || '').trim();
  if (!username || username.length > 120 || /[\u0000-\u001f\u007f]/.test(username) || !password || password.length < 12 || password.length > 256 || !ALLOWED_CLASSES.has(assignedClass) || !ALLOWED_CENTERS.has(center)) {
    return { status: 400, error: 'INVALID_TEACHER_DETAILS' };
  }
  if (typeof hashPassword !== 'function') return { status: 500, error: 'SERVER_CONFIGURATION_MISSING' };
  const { data: matches, error: lookupError } = await db.from('majd_accounts')
    .select('id')
    .eq('username_norm', usernameNorm)
    .limit(1);
  if (lookupError) throw lookupError;
  if ((matches || []).length) return { status: 409, error: 'USERNAME_EXISTS' };
  const credentials = await hashPassword(password);
  const id = crypto.randomUUID();
  const profile = { username, assignedClass, center, canWafdeen: true };
  const row = {
    id,
    username,
    username_norm: usernameNorm,
    account_type: 'staff',
    profile,
    is_active: true,
    password_salt: credentials.salt,
    password_hash: credentials.hash,
    password_change_required: true,
    failed_attempts: 0,
    locked_until: null,
    updated_at: new Date().toISOString()
  };
  const { error } = await db.from('majd_accounts').insert(row);
  if (error) {
    if (isDuplicateError(error)) return { status: 409, error: 'USERNAME_EXISTS' };
    throw error;
  }
  return { status: 201, teacher: { id, username, assignedClass, center, canWafdeen: true } };
}
