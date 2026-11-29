// Database-side narrowing for the "list" op. Before this, every list call read the whole
// collection from the database and filtered in memory. These helpers build a SUPERSET of what the
// caller may read (plus exact equality filters the client asked for). The exact in-memory checks
// (canRead and the filters) still run afterwards, so results are identical, only the read is smaller.
const SAFE_FIELD = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CLASS_FIELDS = ["className", "assignedClass", "class", "class_name"];
const OWNER_FIELDS = ["teacherName", "teacherUsername", "teacherId", "teacher", "studentName", "studentId", "username"];

function quote(value) {
  return '"' + String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
}

// PostgREST or() clause for a non-admin staff user, or null when no narrowing is safe.
export function scopeOrClause(user) {
  const username = String(user?.username || "").trim();
  const uid = String(user?.id || "").trim();
  const cls = String(user?.profile?.assignedClass || "").trim();
  const parts = [];
  if (cls) for (const f of CLASS_FIELDS) parts.push(`data->>${f}.eq.${quote(cls)}`);
  for (const v of new Set([username, uid].filter(Boolean))) {
    for (const f of OWNER_FIELDS) parts.push(`data->>${f}.eq.${quote(v)}`);
  }
  return parts.length ? parts.join(",") : null;
}

// Exact "==" filters on plain top-level fields, as [field, value] pairs for .eq("data->>field", value).
export function equalityPushdown(filters) {
  const out = [];
  for (const f of Array.isArray(filters) ? filters : []) {
    if (f && f.op === "==" && SAFE_FIELD.test(String(f.field || "")) && f.value !== null && f.value !== undefined && typeof f.value !== "object" && String(f.value) !== "") {
      out.push([String(f.field), String(f.value)]);
    }
  }
  return out;
}
