/** Detect university / college grade labels vs school grades (ابتدائي / إعدادي / ثانوي). */
export function isUniversityGrade(grade: string | null | undefined): boolean {
  const g = String(grade || "").trim();
  if (!g) return false;
  if (/(ابتدائ|إعداد|اعداد|ثانوي|رياض أطفال|رياض الاطفال|\bkg\b|kindergarten|grade\s*\d)/i.test(g)) {
    return false;
  }
  if (
    /(جامع|كلي[ةه]|صيدل|هندس|تمريض|أسنان|اسنان|حقوق|تجارة|تجاره|إعلام|اعلام|زراع|حاسبات|علاج طبيعي|إكلينيك|اكلينيك|بكالوريوس|ماجستير|دكتوراه|university|college|faculty|pharm)/i.test(
      g
    )
  ) {
    return true;
  }
  // "طب" as a standalone college, but not e.g. incidental letters
  if (/(^|[^\p{L}])طب([^\p{L}]|$)/u.test(g)) return true;
  if (/(سنة|السنة)\s*(الأولى|الاولى|الأولي|التانية|الثانية|الثالثة|الرابعة|الخامسة|السادسة|أولى|اولى|أولي|تانية|ثانية|ثالثة|رابعة|خامسة|سادسة)/i.test(g)) {
    return true;
  }
  if (/الفرقة\s*(الأولى|الاولى|الثانية|الثالثة|الرابعة|الخامسة|السادسة|أولى|اولى)/i.test(g)) {
    return true;
  }
  return false;
}

/** Primary (ابتدائي) or preparatory (إعدادي) school grades. KG, secondary and university are excluded. */
export function isTimesTablesGrade(grade: string | null | undefined): boolean {
  const g = String(grade || "")
    .trim()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
  if (!g) return false;
  if (isUniversityGrade(grade)) return false;
  if (/(ثانوي|ثانويه|رياض|\bkg\d*\b|kindergarten|حضانه)/i.test(g)) return false;
  return /(ابتدائ|ابتداءي|اعداد)/.test(g);
}

// ---------------------------------------------------------------- fixed grade list + shared library keys

export interface GradeOption {
  /** Stored in children.grade_level. */
  value: string;
  /** Library key part (stable, ascii). */
  key: string;
  stage: "kg" | "primary" | "prep" | "secondary" | "university";
}

const ORD_M = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];
const UNI_YEARS = ["أولى", "ثانية", "ثالثة", "رابعة", "خامسة", "سادسة"];

export const GRADE_OPTIONS: GradeOption[] = [
  { value: "KG1", key: "kg1", stage: "kg" },
  { value: "KG2", key: "kg2", stage: "kg" },
  ...ORD_M.map((o, i) => ({ value: `الصف ${o} الابتدائي`, key: `p${i + 1}`, stage: "primary" as const })),
  ...ORD_M.slice(0, 3).map((o, i) => ({ value: `الصف ${o} الإعدادي`, key: `m${i + 1}`, stage: "prep" as const })),
  ...ORD_M.slice(0, 3).map((o, i) => ({ value: `الصف ${o} الثانوي`, key: `s${i + 1}`, stage: "secondary" as const })),
  ...UNI_YEARS.map((o, i) => ({ value: `سنة ${o} جامعة`, key: `u${i + 1}`, stage: "university" as const })),
];

export const GRADE_STAGE_LABELS: Record<GradeOption["stage"], string> = {
  kg: "رياض الأطفال",
  primary: "ابتدائي",
  prep: "إعدادي",
  secondary: "ثانوي",
  university: "جامعة",
};

export interface StageCardDef {
  stage: Exclude<GradeOption["stage"], "kg">;
  label: string;
  hint: string;
  emoji: string;
}

/** الأربع مراحل الرئيسية لما ولي الأمر يدخل يضيف أو يعدّل طالب. */
export const MAIN_STAGE_CARDS: StageCardDef[] = [
  { stage: "primary", label: "ابتدائي", hint: "الصف 1 – 6", emoji: "🎒" },
  { stage: "prep", label: "إعدادي", hint: "الصف 1 – 3", emoji: "📘" },
  { stage: "secondary", label: "ثانوي", hint: "الصف 1 – 3", emoji: "🎓" },
  { stage: "university", label: "كلية أو جامعة", hint: "سنة 1 – 6 + التخصص", emoji: "🏛️" },
];

/** الكليات الشائعة لطلاب المرحلة الجامعية (مع إمكانية كتابة أي كلية تانية). */
export const COLLEGE_TYPES = [
  "طب بشري",
  "صيدلة",
  "صيدلة إكلينيكية",
  "طب أسنان",
  "هندسة",
  "حاسبات ومعلومات",
  "علوم",
  "تجارة",
  "حقوق",
  "آداب",
  "تربية",
  "تمريض",
  "علاج طبيعي",
  "إعلام",
] as const;

function normAr(s: string): string {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ");
}

const ORD_PATTERNS: RegExp[] = [
  /(الاول|اول|اولي|الاولي|\b1\b|١)/,
  /(الثاني|ثاني|تاني|التاني|الثانيه|ثانيه|تانيه|\b2\b|٢)/,
  /(الثالث|ثالث|تالت|التالت|الثالثه|ثالثه|تالته|\b3\b|٣)/,
  /(الرابع|رابع|الرابعه|رابعه|\b4\b|٤)/,
  /(الخامس|خامس|الخامسه|خامسه|\b5\b|٥)/,
  /(السادس|سادس|السادسه|سادسه|\b6\b|٦)/,
];

function ordinalOf(n: string): number {
  // Check longer/unique words first: search all, pick the earliest match position.
  let best = -1;
  let bestPos = Infinity;
  ORD_PATTERNS.forEach((re, i) => {
    const m = n.match(re);
    if (m && m.index !== undefined && m.index < bestPos) {
      bestPos = m.index;
      best = i + 1;
    }
  });
  return best;
}

/** Parse any stored grade label into a fixed option (+ free specialty text for university). */
export function parseGrade(raw: string | null | undefined): { option: GradeOption | null; specialty: string } {
  const original = String(raw || "").trim();
  const n = normAr(original);
  if (!n) return { option: null, specialty: "" };
  const exact = GRADE_OPTIONS.find((o) => normAr(o.value) === n);
  if (exact) return { option: exact, specialty: "" };
  const kg = n.match(/kg\s*([12])|رياض.*(1|2|اولي|ثانيه|تانيه)/);
  if (kg) {
    const two = /2|ثانيه|تانيه/.test(kg[0]);
    return { option: GRADE_OPTIONS.find((o) => o.key === (two ? "kg2" : "kg1"))!, specialty: "" };
  }
  if (isUniversityGrade(original)) {
    const ord = ordinalOf(n);
    const opt = GRADE_OPTIONS.find((o) => o.key === `u${ord > 0 ? ord : 1}`)!;
    // Specialty = everything after the year words.
    const specialty = original
      .replace(/^(ال)?(سنة|سنه|الفرقة|الفرقه)\s*/u, "")
      .replace(/^(ال)?(أولى|اولى|أولي|اولي|الأولى|الاولى|ثانية|تانية|الثانية|ثالثة|تالتة|الثالثة|رابعة|الرابعة|خامسة|الخامسة|سادسة|السادسة)\s*/u, "")
      .replace(/^جامعة\s*/u, "")
      .trim();
    return { option: opt, specialty };
  }
  const ord = ordinalOf(n);
  if (ord > 0) {
    const stage = /ابتدا/.test(n) ? "p" : /اعداد/.test(n) ? "m" : /ثانوي/.test(n) ? "s" : "";
    if (stage) {
      const opt = GRADE_OPTIONS.find((o) => o.key === `${stage}${ord}`);
      if (opt) return { option: opt, specialty: "" };
    }
  }
  return { option: null, specialty: "" };
}

/** Value to store for a picked option (+ optional university specialty). */
export function composeGradeValue(optionValue: string, specialty?: string): string {
  const opt = GRADE_OPTIONS.find((o) => o.value === optionValue);
  if (!opt) return String(optionValue || "").trim();
  const sp = String(specialty || "").trim();
  if (opt.stage === "university" && sp) return `${opt.value.replace(/\s*جامعة$/u, "")} ${sp}`;
  return opt.value;
}

/** Canonical stored value for any legacy label (unknown labels are returned trimmed). */
export function canonicalGradeValue(raw: string | null | undefined): string {
  const { option, specialty } = parseGrade(raw);
  if (!option) return String(raw || "").trim();
  return composeGradeValue(option.value, specialty);
}

/** Stable key of the shared per-grade library ("lib:m2", "lib:u1:صيدله اكلينيكيه"). */
export function gradeLibraryId(raw: string | null | undefined): string {
  const { option, specialty } = parseGrade(raw);
  if (!option) {
    const n = normAr(String(raw || ""));
    return n ? `lib:x:${n}` : "lib:x:none";
  }
  if (option.stage === "university" && specialty) return `lib:${option.key}:${normAr(specialty)}`;
  return `lib:${option.key}`;
}

export function isLibraryOwnerId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith("lib:");
}

/**
 * Shared foundation library ("التأسيس"): foundation English + foundation math,
 * visible to every child regardless of grade (unlike the per-grade libraries).
 */
export const FOUNDATION_LIBRARY_ID = "lib:foundation";

export function isFoundationLibraryId(id: string | null | undefined): boolean {
  return id === FOUNDATION_LIBRARY_ID;
}

export function isKgGrade(grade: string | null | undefined): boolean {
  return parseGrade(grade).option?.stage === "kg";
}
