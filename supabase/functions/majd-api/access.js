// Pure access rules for majd-api. No Deno or Supabase imports, so node tests can load it.
const adminOnly = new Set(["teachers", "dailyRecordsArchive", "wafdeenTeachers", "wafdeenStudents", "wafdeenSettings", "wafdeenMonthlyReports", "books", "appControl", "appPresence"]);

export function admin(a) {
  return a?.account_type === "staff" && (a?.username_norm === "admin" || a?.profile?.role === "admin");
}

export function ownerScope(user, row) {
  const d = row?.data ?? row ?? {};
  const username = String(user.username || "").trim();
  const uid = String(user.id || "").trim();
  const cls = String(user.profile?.assignedClass || "").trim();
  const rowClass = String(d.className ?? d.assignedClass ?? d.class ?? d.class_name ?? "").trim();
  const owner = String(d.teacherName ?? d.teacherUsername ?? d.teacherId ?? d.teacher ?? d.studentName ?? d.studentId ?? d.username ?? "").trim();
  return (!!cls && rowClass === cls) || owner === username || owner === uid;
}
export function canRead(u, c, r) {
  if (admin(u)) return true;
  if (c === "appControl") return u.account_type === "staff";
  if (c === "appPresence") return false;
  if (u.account_type === "wafdeen_student") return c === "wafdeenDailyRecords" && ownerScope(u, r);
  if (u.account_type === "wafdeen_teacher" || u.profile?.canWafdeen) {
    if (c === "wafdeenStudents") return true;
    if (c === "wafdeenTeachers") return ownerScope(u, r);
    return c.startsWith("wafdeen") && (ownerScope(u, r) || String((r?.data ?? r)?.className || "") === "الوافدين");
  }
  if (adminOnly.has(c)) return false;
  return u.account_type === "staff" && ownerScope(u, r);
}
export function canWrite(u, c, r) {
  if (admin(u)) return true;
  if (c === "appPresence") return u.account_type === "staff";
  if (c === "appControl") return false;
  if (u.account_type === "wafdeen_teacher" || u.profile?.canWafdeen) return ["wafdeenDailyRecords", "wafdeenUsage", "wafdeenExams"].includes(c) && ownerScope(u, r);
  if (u.account_type === "staff") return ["students", "dailyRecords", "shariaGrades", "notes", "payments"].includes(c) && ownerScope(u, r);
  return false;
}

// Upsert guard. The caller must be allowed to write the NEW data, and when a record
// with this id already exists, also the EXISTING data. Without the second check a
// teacher could overwrite or take over another class's record by sending its id
// together with their own className or teacherName.
export function canUpsert(u, c, oldRow, mergedData) {
  if (!canWrite(u, c, { data: mergedData })) return false;
  if (oldRow && !canWrite(u, c, oldRow)) return false;
  return true;
}
