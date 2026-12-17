/**
 * Student profile data (phase 1): gender, birth date and appearance.
 *
 * Pure/client-safe helpers shared by the DB layer, APIs and UI.
 * Gender and birth date are real student data entered by the parent (or the
 * student in their own settings) — never inferred and stored from the name.
 * `suggestGenderFromName` only produces a suggestion the parent must confirm.
 * Age is always computed from the birth date, never stored as a fixed number.
 */

export type ChildGender = "boy" | "girl";

/** Appearance choices saved per student (editor arrives in phase 3). */
export interface ChildAppearance {
  skinTone?: string;
  hairStyle?: string;
  hairColor?: string;
  eyes?: string;
  glasses?: string;
  outfit?: string;
}

const APPEARANCE_KEYS = ["skinTone", "hairStyle", "hairColor", "eyes", "glasses", "outfit"] as const;

export function parseChildGender(value: unknown): ChildGender | null {
  return value === "boy" || value === "girl" ? value : null;
}

/** Companion character derived from gender: boy -> رفيق, girl -> رفيقة. */
export function characterFromGender(gender: ChildGender | null | undefined): ChildGender | null {
  return parseChildGender(gender);
}

export function genderLabelAr(gender: ChildGender | null | undefined): string {
  if (gender === "boy") return "ولد";
  if (gender === "girl") return "بنت";
  return "غير محدد";
}

const BIRTH_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validate a birth date string (YYYY-MM-DD). Returns the normalized value,
 * null for empty input (clearing), and throws an Arabic error for bad input.
 */
export function normalizeBirthDate(value: unknown, today = new Date()): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new Error("تاريخ الميلاد غير صحيح");
  const cleaned = value.trim();
  if (!cleaned) return null;
  if (!BIRTH_DATE_RE.test(cleaned)) throw new Error("تاريخ الميلاد لازم يكون بصيغة يوم/شهر/سنة صحيحة");
  const [y, m, d] = cleaned.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    throw new Error("تاريخ الميلاد غير موجود في التقويم");
  }
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
    today.getDate()
  ).padStart(2, "0")}`;
  if (cleaned > todayKey) throw new Error("تاريخ الميلاد لا يمكن أن يكون في المستقبل");
  if (y < today.getFullYear() - 40) throw new Error("تاريخ الميلاد قديم جداً — تأكد من السنة");
  return cleaned;
}

/** Whole years of age on `today`, or null without a valid birth date. */
export function ageYearsFromBirthDate(
  birthDate: string | null | undefined,
  today = new Date()
): number | null {
  if (!birthDate || !BIRTH_DATE_RE.test(birthDate)) return null;
  const [y, m, d] = birthDate.split("-").map(Number);
  let age = today.getFullYear() - y;
  const month = today.getMonth() + 1;
  if (month < m || (month === m && today.getDate() < d)) age -= 1;
  return age >= 0 ? age : null;
}

export function ageLabelAr(birthDate: string | null | undefined, today = new Date()): string {
  const age = ageYearsFromBirthDate(birthDate, today);
  if (age === null) return "";
  if (age === 0) return "أقل من سنة";
  if (age === 1) return "سنة واحدة";
  if (age === 2) return "سنتان";
  if (age <= 10) return `${age} سنوات`;
  return `${age} سنة`;
}

/** Validate/normalize an appearance object (or its JSON string) for storage. */
export function normalizeAppearance(value: unknown): ChildAppearance {
  let raw: unknown = value;
  if (typeof value === "string") {
    if (!value.trim()) return {};
    try {
      raw = JSON.parse(value);
    } catch {
      throw new Error("بيانات المظهر غير صحيحة");
    }
  }
  if (raw === null || raw === undefined) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("بيانات المظهر غير صحيحة");
  const out: ChildAppearance = {};
  for (const key of APPEARANCE_KEYS) {
    const v = (raw as Record<string, unknown>)[key];
    if (v === undefined || v === null || v === "") continue;
    if (typeof v !== "string" || v.length > 40 || !/^[\p{L}\p{N}#._-]+$/u.test(v)) {
      throw new Error("بيانات المظهر غير صحيحة");
    }
    out[key] = v;
  }
  return out;
}

export function parseAppearanceJson(value: unknown): ChildAppearance {
  try {
    return normalizeAppearance(value);
  } catch {
    return {};
  }
}

// Conservative, well-known first names only. Anything ambiguous or unknown
// returns null — the parent always picks/confirms the gender themselves.
const GIRL_NAMES = new Set([
  "ريم", "مريم", "سارة", "سلمى", "نور", "هالة", "فاطمة", "عائشة", "خديجة", "زينب",
  "ليلى", "هند", "أسماء", "منى", "هدى", "رنا", "دينا", "لينا", "جنى", "سدرة",
  "حلا", "تالا", "لارا", "مايا", "آية", "إيمان", "أمل", "ريماس", "شهد", "فرح",
  "ملك", "حبيبة", "نورهان", "ياسمين", "دنيا", "سما", "رودينا", "لمار", "فيروز",
]);
const BOY_NAMES = new Set([
  "حازم", "حذيفة", "مصعب", "محمد", "أحمد", "يوسف", "عمر", "علي", "خالد", "كريم",
  "طارق", "سامي", "زياد", "آدم", "يحيى", "إبراهيم", "حسن", "حسين", "مازن", "فارس",
  "سيف", "نور الدين", "عبد الله", "عبدالله", "حمزة", "بلال", "أنس", "رامي", "هاني",
  "وليد", "شريف", "عمرو", "مروان", "ياسين", "سليم", "نبيل", "جمال", "هشام", "تامر",
]);

/**
 * Suggestion only — never stored automatically. The UI shows it as a chip the
 * parent taps to confirm; ignoring it leaves gender unset.
 */
export function suggestGenderFromName(name: string): ChildGender | null {
  const first = String(name || "").trim().split(/\s+/)[0]?.replace(/[ً-ٰٟ]/g, "") || "";
  if (!first) return null;
  if (GIRL_NAMES.has(first)) return "girl";
  if (BOY_NAMES.has(first)) return "boy";
  return null;
}
