/**
 * Spoken-text layer for Rafiq's Arabic voice (Phonon, gradium/phonon-40m-ar).
 *
 * Everything Rafiq speaks — lesson summaries, stories, word-card meanings,
 * and his encouragement/instruction templates too — is *spoken* in simple
 * Modern Standard Arabic (فصحى مبسطة) that suits the child's age, while the
 * text the child reads on screen stays byte-for-byte unchanged: this module
 * only ever produces a separate spoken copy, it never mutates display text.
 *
 * The conversion is deterministic and rule-based (dictionary + number/unit
 * verbalization), memoized per (kind, text) so repeated requests never
 * re-convert; the resulting spoken text is what gets hashed/cached together
 * with the generated audio (summary-audio content hash, /api/tts disk cache).
 *
 * Activation: gated by RAFIQ_SPOKEN_FUSHA=1 so summaries are never
 * regenerated with a non-Phonon voice before Phonon is the primary voice.
 * Flip the env flag when Phonon goes live as Tier 0 and every path below
 * starts speaking Fusha with no code change.
 */

export const SPOKEN_FUSHA_VERSION = 2;

export type SpokenContentKind =
  | "summary"
  | "story"
  | "word-card"
  | "encouragement"
  | "instruction";

const CONVERTED_KINDS: ReadonlySet<SpokenContentKind> = new Set([
  "summary",
  "story",
  "word-card",
  "encouragement",
  "instruction",
]);

export function isSpokenFushaEnabled(): boolean {
  return (
    typeof process !== "undefined" &&
    process.env?.RAFIQ_SPOKEN_FUSHA === "1"
  );
}

// ------------------------------------------------------------------ numbers
const ONES = [
  "صفر",
  "واحد",
  "اثنان",
  "ثلاثة",
  "أربعة",
  "خمسة",
  "ستة",
  "سبعة",
  "ثمانية",
  "تسعة",
  "عشرة",
  "أحد عشر",
  "اثنا عشر",
];
const TEENS: Record<number, string> = {
  13: "ثلاثة عشر",
  14: "أربعة عشر",
  15: "خمسة عشر",
  16: "ستة عشر",
  17: "سبعة عشر",
  18: "ثمانية عشر",
  19: "تسعة عشر",
};
const TENS: Record<number, string> = {
  20: "عشرون",
  30: "ثلاثون",
  40: "أربعون",
  50: "خمسون",
  60: "ستون",
  70: "سبعون",
  80: "ثمانون",
  90: "تسعون",
};
const HUNDREDS: Record<number, string> = {
  1: "مئة",
  2: "مئتان",
  3: "ثلاثمئة",
  4: "أربعمئة",
  5: "خمسمئة",
  6: "ستمئة",
  7: "سبعمئة",
  8: "ثمانمئة",
  9: "تسعمئة",
};

function below100(n: number): string {
  if (n <= 12) return ONES[n];
  if (n < 20) return TEENS[n];
  const unit = n % 10;
  const tens = n - unit;
  return unit === 0 ? TENS[tens] : `${ONES[unit]} و${TENS[tens]}`;
}

function below1000(n: number): string {
  if (n < 100) return below100(n);
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return rest === 0 ? HUNDREDS[h] : `${HUNDREDS[h]} و${below100(rest)}`;
}

export function fushaIntegerToWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999) return String(n);
  if (n < 1000) return below1000(n);
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  const tWord =
    thousands === 1
      ? "ألف"
      : thousands === 2
        ? "ألفان"
        : thousands <= 10
          ? `${below100(thousands)} آلاف`
          : `${below1000(thousands)} ألف`;
  return rest === 0 ? tWord : `${tWord} و${below1000(rest)}`;
}

function fushaNumberToWords(raw: string): string {
  const clean = raw.replace(/[,٬]/g, "");
  const [intPart, frac] = clean.split(/[.٫]/);
  const whole = fushaIntegerToWords(Number(intPart || "0"));
  if (!frac) return whole;
  return `${whole} فاصلة ${frac
    .split("")
    .map((d) => ONES[Number(d)])
    .join(" ")}`;
}

// ------------------------------------------------------- Egyptian → Fusha
/** Whole-word replacements (applied on word boundaries only). */
const WORD_MAP: Record<string, string> = {
  // connectors / adverbs
  عشان: "لأن",
  علشان: "لأن",
  كده: "هكذا",
  كدا: "هكذا",
  دلوقتي: "الآن",
  دلوقت: "الآن",
  النهارده: "اليوم",
  النهاردة: "اليوم",
  بكره: "غدًا",
  بكرة: "غدًا",
  امبارح: "أمس",
  اوي: "جدًّا",
  أوي: "جدًّا",
  شوية: "قليلًا",
  كمان: "أيضًا",
  برضه: "أيضًا",
  لسه: "ما زال",
  دايماً: "دائمًا",
  دايما: "دائمًا",
  ابداً: "أبدًا",
  لازم: "يجب أن",
  مافيش: "لا يوجد",
  مفيش: "لا يوجد",
  // question words / demonstratives
  فين: "أين",
  امتى: "متى",
  إمتى: "متى",
  ازاي: "كيف",
  إزاي: "كيف",
  ليه: "لماذا",
  ايه: "ماذا",
  إيه: "ماذا",
  مين: "من",
  كام: "كم",
  ده: "هذا",
  دي: "هذه",
  دول: "هؤلاء",
  // common verbs
  عايز: "يريد",
  عايزة: "تريد",
  عاوز: "يريد",
  بيبقى: "يصبح",
  بيكون: "يكون",
  هتلاقي: "ستجد",
  هنلاقي: "سنجد",
  بنلاقي: "نجد",
  نلاقي: "نجد",
  تلاقي: "تجد",
  بيروح: "يذهب",
  بييجي: "يأتي",
  بياخد: "يأخذ",
  بيحط: "يضع",
  بيكبر: "يكبر",
  بيصغر: "يصغر",
  بيتغير: "يتغير",
  بيتحرك: "يتحرك",
  بيدور: "يدور",
  بيلف: "يدور",
  بيشتغل: "يعمل",
  بيستخدم: "يستخدم",
  بنستخدم: "نستخدم",
  هنستخدم: "سنستخدم",
  بيقدر: "يستطيع",
  يقدر: "يستطيع",
  نقدر: "نستطيع",
  تقدر: "تستطيع",
  بيحصل: "يحدث",
  اللي: "التي",
  بتنور: "تضيء",
  بينور: "يضيء",
  بيزيد: "يزيد",
  بيقل: "يقل",
  // nouns / everyday words
  حاجة: "شيء",
  حاجات: "أشياء",
  الميه: "الماء",
  المية: "الماء",
  ميه: "ماء",
  الارض: "الأرض",
  السما: "السماء",
  هوا: "هواء",
  ايد: "يد",
  وش: "وجه",
  ضهر: "ظهر",
  عيال: "أطفال",
  صحاب: "أصدقاء",
  صاحب: "صديق",
  سنين: "سنوات",
  ايام: "أيام",
  اسبوع: "أسبوع",
  // place / possession
  جوه: "داخل",
  جوّه: "داخل",
  بره: "خارج",
  برّه: "خارج",
  جنب: "بجانب",
  قدام: "أمام",
  ورا: "خلف",
  عنده: "لديه",
  عندها: "لديها",
  عندنا: "لدينا",
  // comparatives / ordinals
  اكتر: "أكثر",
  اقل: "أقل",
  اكبر: "أكبر",
  اصغر: "أصغر",
  اطول: "أطول",
  اقصر: "أقصر",
  اسرع: "أسرع",
  احسن: "أفضل",
  الاول: "الأول",
  التاني: "الثاني",
  التالت: "الثالث",
  // Egyptian number words → Fusha number words
  اتنين: "اثنان",
  تلاتة: "ثلاثة",
  اربعة: "أربعة",
  تمانية: "ثمانية",
  حداشر: "أحد عشر",
  اتناشر: "اثنا عشر",
  تلتاشر: "ثلاثة عشر",
  اربعتاشر: "أربعة عشر",
  خمستاشر: "خمسة عشر",
  ستاشر: "ستة عشر",
  سبعتاشر: "سبعة عشر",
  تمنتاشر: "ثمانية عشر",
  تسعتاشر: "تسعة عشر",
  عشرين: "عشرون",
  تلاتين: "ثلاثون",
  اربعين: "أربعون",
  تمانين: "ثمانون",
  مية: "مئة",
  ميتين: "مئتان",
  تلتمية: "ثلاثمئة",
  ربعمية: "أربعمئة",
  خمسمية: "خمسمئة",
  ستمية: "ستمئة",
  سبعمية: "سبعمئة",
  تمنمية: "ثمانمئة",
  تسعمية: "تسعمئة",
  ألفين: "ألفان",
  // encouragement / instruction templates
  يلا: "هيا",
  تعالى: "هيا بنا",
  برافو: "أحسنت",
  هنراجع: "سنراجع",
  هنتعلم: "سنتعلم",
  هنشوف: "سنرى",
  نشوف: "نرى",
  معايا: "معي",
  ورايا: "معي",
  قولها: "قلها",
  قول: "قل",
  خلصنا: "أنهينا",
  "خلّصنا": "أنهينا",
  خلصت: "أنهيت",
  "خلّصت": "أنهيت",
  الغلط: "الخطأ",
  غلط: "خطأ",
  غلطة: "خطأ",
  غلطات: "أخطاء",
  الصح: "الصواب",
  صح: "صواب",
  ركّز: "ركز",
  فكّر: "فكر",
  بيك: "بك",
  ليك: "لك",
  الجاي: "القادم",
  فات: "الماضي",
  أكتر: "أكثر",
  كويس: "جيد",
  دقايق: "دقائق",
  بيغلط: "يخطئ",
  بتتنسي: "تُنسى",
  محتاجة: "تحتاج إلى",
  نكمّل: "نكمل",
  حلّيت: "حللت",
  أحسن: "أفضل",
  عندك: "لديك",
};

/** Multi-word phrases, applied before single words. */
const PHRASE_MAP: Array<[RegExp, string]> = [
  [/خلّي بالك/g, "انتبه"],
  [/خلي بالك/g, "انتبه"],
  [/يلا بينا/g, "هيا بنا"],
  [/أهلاً بيك/g, "أهلًا بك"],
  [/أهلاً يا/g, "أهلًا بك يا"],
  [/من غير/g, "من دون"],
  [/لازم أن/g, "يجب أن"],
  [/عشان كده/g, "لذلك"],
  [/علشان كده/g, "لذلك"],
  [/قد ايه/g, "كم"],
  [/في المية/g, "بالمئة"],
  [/على طول/g, "دائمًا"],
  [/كل شوية/g, "بين حين وآخر"],
  [/(^|[.؟!]\s*)فيه\s/g, "$1يوجد "],
];

/** Latin units spoken in Arabic (only right after a number). */
const LATIN_UNITS: Record<string, string> = {
  km: "كيلومتر",
  m: "متر",
  cm: "سنتيمتر",
  mm: "ملليمتر",
  kg: "كيلوجرام",
  g: "جرام",
  mg: "ملليجرام",
  l: "لتر",
  ml: "ملليلتر",
  min: "دقيقة",
  h: "ساعة",
  s: "ثانية",
};

const ARABIC_UNIT_ABBR: Record<string, string> = {
  كجم: "كيلوجرام",
  جم: "جرام",
  ملجم: "ملليجرام",
  سم: "سنتيمتر",
  ملم: "ملليمتر",
  كم: "كيلومتر",
  مل: "ملليلتر",
  دسم: "ديسيمتر",
};

/**
 * English science terms inside Arabic prose → Arabic spoken form.
 * Applied only when the text is predominantly Arabic, so English-lesson
 * vocabulary (spoken in English) is never rewritten.
 */
const ENGLISH_TERMS: Record<string, string> = {
  photosynthesis: "البناء الضوئي",
  gravity: "الجاذبية",
  energy: "الطاقة",
  oxygen: "الأكسجين",
  carbon: "الكربون",
  hydrogen: "الهيدروجين",
  atom: "الذرة",
  molecule: "الجزيء",
  cell: "الخلية",
  cells: "الخلايا",
  fraction: "الكسر",
  numerator: "البسط",
  denominator: "المقام",
  triangle: "المثلث",
  square: "المربع",
  circle: "الدائرة",
  angle: "الزاوية",
  equation: "المعادلة",
  variable: "المتغير",
  computer: "الحاسوب",
  internet: "الإنترنت",
};

const EMOJI_RE =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{2B50}\u{2B06}\u{2B07}]/gu;

function convertContent(raw: string): string {
  let text = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(EMOJI_RE, " ")
    .replace(/\*\*/g, "")
    .replace(/`/g, "");

  for (const [re, replacement] of PHRASE_MAP) {
    text = text.replace(re, replacement);
  }

  // Percent and temperature before bare-number verbalization.
  text = text
    .replace(/(\d+(?:[.,٫]\d+)?)\s*%/g, (_m, n: string) => `${fushaNumberToWords(n)} بالمئة`)
    .replace(/(\d+(?:[.,٫]\d+)?)\s*°\s*C\b/gi, (_m, n: string) => `${fushaNumberToWords(n)} درجة مئوية`)
    .replace(/(\d+)\s*\/\s*(\d+)/g, (_m, a: string, b: string) =>
      `${fushaIntegerToWords(Number(a))} على ${fushaIntegerToWords(Number(b))}`
    );

  // Number + Latin unit: "5 km" → "خمسة كيلومتر".
  text = text.replace(
    /(\d+(?:[.,٫]\d+)?)\s*(km|cm|mm|kg|mg|ml|min|m|g|l|h|s)\b/gi,
    (_m, n: string, unit: string) =>
      `${fushaNumberToWords(n)} ${LATIN_UNITS[unit.toLowerCase()] || unit}`
  );

  // Number + Arabic unit abbreviation: "٥ كم" → "خمسة كيلومتر". Only right
  // after a number — a bare «كم» is the question word "how much" (KG asks
  // «كم يساوي ثلاثة زائد اثنين؟») and must never become «كيلومتر».
  text = text.replace(
    /(\d+(?:[.,٫]\d+)?)\s*(كجم|ملجم|ملم|دسم|جم|سم|كم|مل)(?![\u0621-\u064A])/g,
    (_m, n: string, unit: string) =>
      `${fushaNumberToWords(n)} ${ARABIC_UNIT_ABBR[unit] || unit}`
  );

  // Remaining bare numbers → Fusha words.
  text = text.replace(/\d+(?:[.,٫]\d+)?/g, (n) => fushaNumberToWords(n));

  // English terms only inside predominantly-Arabic prose.
  const arabicLetters = (text.match(/[؀-ۿ]/g) || []).length;
  const latinLetters = (text.match(/[A-Za-z]/g) || []).length;
  if (arabicLetters > 0 && arabicLetters >= latinLetters) {
    text = text.replace(/[A-Za-z]+/g, (w) => ENGLISH_TERMS[w.toLowerCase()] || w);
  }

  // Whole-word Egyptian → Fusha; glued conjunction و (والميه، وعشرين) and
  // definite ال (الحاجة) are kept and the rest of the word is converted.
  const lookup = (w: string): string | undefined =>
    WORD_MAP[w] || WORD_MAP[w.replace(/[\u064B-\u0652\u0670]/g, "")];
  text = text.replace(/[\u0621-\u064A\u064B-\u0652\u066E-\u06D3\u0670]+/g, (w) => {
    const direct = lookup(w);
    if (direct) return direct;
    if (w.startsWith("وال") && w.length > 4) {
      const rest = lookup(w.slice(3)) || lookup(w.slice(1));
      if (rest) return rest.startsWith("ال") ? `و${rest}` : `وال${rest}`;
    }
    if (w.startsWith("و") && w.length > 2) {
      const rest = lookup(w.slice(1));
      if (rest) return `و${rest}`;
    }
    if (w.startsWith("ال") && w.length > 3) {
      const rest = lookup(w.slice(2));
      if (rest) return rest.startsWith("ال") ? rest : `ال${rest}`;
    }
    return w;
  });

  return text.replace(/\s+/g, " ").replace(/\s+([،.!؟])/g, "$1").trim();
}

const memo = new Map<string, string>();
const MEMO_MAX = 500;

/**
 * Spoken copy of `text` for the given content kind. Every kind — summary,
 * story, word-card, encouragement and instruction — returns simple-Fusha
 * spoken text. The display text is never modified — callers keep showing
 * the original.
 */
export function toSpokenFusha(text: string, kind: SpokenContentKind): string {
  if (!CONVERTED_KINDS.has(kind)) return text;
  const key = `${kind}\u0000${text}`;
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  const converted = convertContent(text);
  if (memo.size >= MEMO_MAX) memo.clear();
  memo.set(key, converted);
  return converted;
}
