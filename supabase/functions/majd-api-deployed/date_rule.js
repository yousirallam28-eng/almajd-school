// Server-side version of the "teachers register only today" rule. Before this the rule
// lived only in the browser, so a teacher could call the API with any past date.
import { admin } from "./access.js";

const DATED_COLLECTIONS = new Set(["dailyRecords", "shariaGrades"]);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function todayInZone(nowMs = Date.now(), timeZone = "Africa/Cairo") {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(nowMs));
}

export function recordDay(data) {
  const d = String(data?.dateISO ?? "").trim().slice(0, 10);
  return ISO_DAY.test(d) ? d : "";
}

function isDeletedFlag(data) {
  const v = data?._deleted;
  return v === true || v === 1 || ["true", "1", "yes"].includes(String(v ?? "").trim().toLowerCase());
}

// True when the rule applies and the caller may NOT write this record. Pass adminProfile
// lazily: it is only needed when the date is not today.
export function needsAdminProfile(user, collection, mergedData, nowMs, timeZone) {
  if (!DATED_COLLECTIONS.has(collection) || admin(user) || user?.account_type !== "staff") return false;
  const day = recordDay(mergedData);
  if (!day || isDeletedFlag(mergedData) || day === todayInZone(nowMs, timeZone)) return false;
  const p = user.profile || {};
  return !(p.assignedClass === "الكل" || p.center === "الكل" || p.quickRegistrationDateEditAllowed === true);
}

export function violatesDateRule({ user, collection, mergedData, adminProfile = null, nowMs = Date.now(), timeZone = "Africa/Cairo" }) {
  if (!DATED_COLLECTIONS.has(collection)) return false;
  if (admin(user) || user?.account_type !== "staff") return false;
  const day = recordDay(mergedData);
  if (!day) return false;
  if (isDeletedFlag(mergedData)) return false;
  if (day === todayInZone(nowMs, timeZone)) return false;
  const p = user.profile || {};
  // Same permissions the site already uses in the browser:
  if (p.assignedClass === "الكل" || p.center === "الكل") return false; // class managers
  if (p.quickRegistrationDateEditAllowed === true) return false; // Quick Registration date permission
  const cls = String(mergedData?.className ?? "").trim();
  const perms = adminProfile?.dailyDateEditPermissions; // daily form: per-class permission set by admin
  if (cls && perms && typeof perms === "object" && perms[cls] === true) return false;
  return true;
}
