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

/** Appearance choices saved per student (edited in phase 3, shown in game). */
export interface ChildAppearance {
  skinTone?: string;
  hairStyle?: string;
  hairColor?: string;
  eyes?: string;
  glasses?: string;
  outfit?: string;
}

const APPEARANCE_KEYS = ["skinTone", "hairStyle", "hairColor", "eyes", "glasses", "outfit"] as const;
export type AppearanceKey = (typeof APPEARANCE_KEYS)[number];
export type ResolvedAppearance = Required<ChildAppearance>;

/**
 * Procedural appearance catalog (phases 2+3) — the single source of truth
 * shared by the site editor/avatar and mirrored in Godot
 * (game3d/scripts/appearance_catalog.gd). Ids are stored in
 * children.appearance_json; colors render both the SVG avatar and the 3D
 * character. Keep the two catalogs in sync when adding options.
 */
export interface AppearanceOption {
  id: string;
  labelAr: string;
  /** Swatch / primary color. */
  color: string;
  /** Secondary color (outfit trim / bottom). */
  color2?: string;
}

export const APPEARANCE_OPTIONS: Record<AppearanceKey, AppearanceOption[]> = {
  skinTone: [
    { id: "fair", labelAr: "فاتحة", color: "#F6D7B8" },
    { id: "light", labelAr: "قمحية فاتحة", color: "#EFC39A" },
    { id: "medium", labelAr: "قمحية", color: "#DDA26F" },
    { id: "tan", labelAr: "سمراء", color: "#B97A4A" },
    { id: "deep", labelAr: "سمراء غامقة", color: "#8A5A33" },
  ],
  hairStyle: [
    { id: "short", labelAr: "قصير", color: "#3B2A20" },
    { id: "spiky", labelAr: "واقف", color: "#3B2A20" },
    { id: "curly", labelAr: "كيرلي", color: "#3B2A20" },
    { id: "long", labelAr: "طويل", color: "#3B2A20" },
    { id: "ponytail", labelAr: "ذيل حصان", color: "#3B2A20" },
    { id: "bun", labelAr: "كعكة", color: "#3B2A20" },
  ],
  hairColor: [
    { id: "black", labelAr: "أسود", color: "#241A14" },
    { id: "brown", labelAr: "بني", color: "#5A3A22" },
    { id: "light-brown", labelAr: "بني فاتح", color: "#8A5A33" },
    { id: "blond", labelAr: "أشقر", color: "#D9A94A" },
    { id: "red", labelAr: "أحمر", color: "#B44A26" },
    { id: "blue", labelAr: "أزرق مرح", color: "#2B6CB0" },
    { id: "purple", labelAr: "بنفسجي مرح", color: "#7A4FB5" },
  ],
  eyes: [
    { id: "brown", labelAr: "بنية", color: "#4A2E1B" },
    { id: "black", labelAr: "سوداء", color: "#1C1A18" },
    { id: "hazel", labelAr: "عسلية", color: "#8A6A2F" },
    { id: "green", labelAr: "خضراء", color: "#2F7D4F" },
    { id: "blue", labelAr: "زرقاء", color: "#2B6CB0" },
  ],
  glasses: [
    { id: "none", labelAr: "من غير نظارة", color: "#E4D9C8" },
    { id: "round", labelAr: "نظارة دائرية", color: "#333A45" },
    { id: "square", labelAr: "نظارة مربعة", color: "#7A4FB5" },
    { id: "sunglasses", labelAr: "نظارة شمس", color: "#1C1A18" },
  ],
  outfit: [
    { id: "teal", labelAr: "أخضر رفيق", color: "#14806E", color2: "#263D5C" },
    { id: "coral", labelAr: "مرجاني", color: "#E86A5A", color2: "#7A4FB5" },
    { id: "blue", labelAr: "أزرق", color: "#2B6CB0", color2: "#263D5C" },
    { id: "purple", labelAr: "بنفسجي", color: "#7A4FB5", color2: "#E86A5A" },
    { id: "pink", labelAr: "وردي", color: "#E88BB0", color2: "#7A4FB5" },
    { id: "yellow", labelAr: "أصفر الشمس", color: "#E6A817", color2: "#14806E" },
    { id: "red", labelAr: "أحمر", color: "#C93B3B", color2: "#263D5C" },
    { id: "green", labelAr: "أخضر فاتح", color: "#4CAF6D", color2: "#5A3A22" },
  ],
};

export const APPEARANCE_FIELD_LABELS_AR: Record<AppearanceKey, string> = {
  skinTone: "لون البشرة",
  hairStyle: "شكل الشعر",
  hairColor: "لون الشعر",
  eyes: "لون العيون",
  glasses: "النظارة",
  outfit: "الزي",
};

export function appearanceOption(key: AppearanceKey, id: string | undefined): AppearanceOption {
  const list = APPEARANCE_OPTIONS[key];
  return list.find((o) => o.id === id) ?? list[0];
}

export function defaultAppearanceForGender(gender: ChildGender | null | undefined): ResolvedAppearance {
  return gender === "girl"
    ? { skinTone: "light", hairStyle: "long", hairColor: "black", eyes: "brown", glasses: "none", outfit: "coral" }
    : { skinTone: "light", hairStyle: "short", hairColor: "black", eyes: "brown", glasses: "none", outfit: "teal" };
}

/**
 * Fill every appearance field with a valid catalog id: stored value when it
 * is a known option, otherwise the gender default. Unknown legacy values
 * (phase 1 accepted free-form strings) fall back instead of breaking render.
 */
export function resolveAppearance(
  appearance: ChildAppearance | null | undefined,
  gender: ChildGender | null | undefined
): ResolvedAppearance {
  const defaults = defaultAppearanceForGender(gender);
  const out = { ...defaults };
  for (const key of APPEARANCE_KEYS) {
    const v = appearance?.[key];
    if (v && APPEARANCE_OPTIONS[key].some((o) => o.id === v)) out[key] = v;
  }
  return out;
}

/**
 * Strict check for editor saves: every provided field must be a known
 * catalog id. Throws an Arabic error otherwise (storage stays permissive
 * for legacy values; rendering resolves unknowns to defaults).
 */
export function assertValidAppearanceIds(appearance: ChildAppearance): void {
  for (const key of APPEARANCE_KEYS) {
    const v = appearance[key];
    if (v === undefined) continue;
    if (!APPEARANCE_OPTIONS[key].some((o) => o.id === v)) {
      throw new Error("اختيار مظهر غير معروف — جرّب تاني");
    }
  }
}

/** Coarse size band sent to the game instead of a birth date / exact age. */
export type AgeBand = "small" | "medium" | "large";

export function ageBandFromAgeYears(age: number | null | undefined): AgeBand {
  if (age === null || age === undefined || !Number.isFinite(age)) return "medium";
  if (age <= 7) return "small";
  if (age <= 11) return "medium";
  return "large";
}

/**
 * Age band for the courtyard: from the birth date when set, else estimated
 * from the grade stage only (KG/early primary = small, prep+ = large).
 * Only the band ever leaves the server — never the birth date itself.
 */
export function ageBandForChild(
  birthDate: string | null | undefined,
  gradeLevel: string | null | undefined,
  today = new Date()
): AgeBand {
  const age = ageYearsFromBirthDate(birthDate, today);
  if (age !== null) return ageBandFromAgeYears(age);
  const g = String(gradeLevel || "").trim();
  if (/^(KG|kg)/.test(g) || /رياض|حضانة|تمهيدي/.test(g)) return "small";
  if (/الأول الابتدائي|الثاني الابتدائي/.test(g)) return "small";
  if (/إعدادي|اعدادي|ثانوي|جامعة|كلية/.test(g)) return "large";
  return "medium";
}

export function ageBandScale(band: AgeBand): number {
  return band === "small" ? 0.78 : band === "large" ? 1.06 : 0.93;
}

/** First name only — what the game courtyard label shows. */
export function firstNameOf(name: string | null | undefined): string {
  return String(name || "").trim().split(/\s+/)[0] || "طالب";
}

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
