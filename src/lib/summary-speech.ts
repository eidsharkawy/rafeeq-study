/**
 * Turns a lesson summary into a spoken script: a list of Arabic / English speech pieces and pauses.
 * Pure helpers, no app imports and no non-erasable TypeScript syntax, so Node can run it directly
 * (scripts/test-summary-speech.ts) and the server can reuse it. Arabic is spoken with the Egyptian
 * voice, Latin text (English words, sentences) with an English voice, and math is read out in words.
 */
import type { LessonSummaryContent } from "./lesson-summary-core.ts";
import { fushaIntegerToWords, isSpokenFushaEnabled, toSpokenFusha } from "./spoken-fusha.ts";

/** Spoken register for the whole summary, templates/encouragement included. */
export type SummarySpeechRegister = "fusha" | "egyptian";
function defaultRegister(): SummarySpeechRegister {
  return isSpokenFushaEnabled() ? "fusha" : "egyptian";
}

export const SPEECH_VERSION = 1;
export const NATURAL_SPEECH_VERSION = 2;
export const AR_VOICE = "ar-EG-SalmaNeural";
export const EN_VOICE = "en-US-AriaNeural";
export const SPEECH_RATE = "-10%";

export type SpeechPiece =
  | { kind: "speech"; lang: "ar" | "en"; text: string }
  | { kind: "pause"; ms: number };

export interface NaturalSpeechBlock {
  text: string;
  pauseAfterMs: number;
}

// ---------------------------------------------------------------- numbers in Egyptian Arabic
const ONES = ["صفر", "واحد", "اتنين", "تلاتة", "اربعة", "خمسة", "ستة", "سبعة", "تمانية", "تسعة", "عشرة", "حداشر", "اتناشر"];
const TEENS: Record<number, string> = {
  13: "تلتاشر",
  14: "اربعتاشر",
  15: "خمستاشر",
  16: "ستاشر",
  17: "سبعتاشر",
  18: "تمنتاشر",
  19: "تسعتاشر",
};
const TENS: Record<number, string> = {
  20: "عشرين",
  30: "تلاتين",
  40: "اربعين",
  50: "خمسين",
  60: "ستين",
  70: "سبعين",
  80: "تمانين",
  90: "تسعين",
};
const HUNDREDS: Record<number, string> = {
  1: "مية",
  2: "ميتين",
  3: "تلتمية",
  4: "ربعمية",
  5: "خمسمية",
  6: "ستمية",
  7: "سبعمية",
  8: "تمنمية",
  9: "تسعمية",
};
const THOUSAND_COUNTS: Record<number, string> = {
  3: "تلات آلاف",
  4: "اربع آلاف",
  5: "خمس آلاف",
  6: "ست آلاف",
  7: "سبع آلاف",
  8: "تمن آلاف",
  9: "تسع آلاف",
  10: "عشر آلاف",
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

export function integerToArabicWords(n: number): string {
  if (!Number.isFinite(n) || n < 0) return String(n);
  if (n < 1000) return below1000(n);
  if (n >= 1e12) return String(n);
  const parts: string[] = [];
  const millions = Math.floor(n / 1e6);
  const thousands = Math.floor((n % 1e6) / 1000);
  const rest = n % 1000;
  if (millions > 0) {
    parts.push(millions === 1 ? "مليون" : millions === 2 ? "مليونين" : millions <= 10 ? `${below100(millions)} ملايين` : `${integerToArabicWords(millions)} مليون`);
  }
  if (thousands > 0) {
    parts.push(
      thousands === 1
        ? "ألف"
        : thousands === 2
          ? "ألفين"
          : THOUSAND_COUNTS[thousands] || `${integerToArabicWords(thousands)} ألف`
    );
  }
  if (rest > 0) parts.push(below1000(rest));
  return parts.join(" و");
}

/** "3.5" -> "تلاتة فاصلة خمسة"; digits after the point are read one by one. */
export function numberToArabicWords(raw: string): string {
  const clean = raw.replace(/[,\u066C]/g, "");
  const [intPart, frac] = clean.split(/[.\u066B]/);
  const whole = integerToArabicWords(Number(intPart || "0"));
  if (!frac) return whole;
  return `${whole} فاصلة ${frac.split("").map((d) => ONES[Number(d)]).join(" ")}`;
}

function westernDigits(s: string): string {
  return s.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

// ---------------------------------------------------------------- math expressions
const LETTER_NAMES: Record<string, string> = {
  x: "س",
  y: "ص",
  z: "ع",
  a: "أ",
  b: "ب",
  c: "ج",
  d: "د",
  e: "هـ",
  f: "ف",
  g: "ج",
  h: "ع",
  k: "ك",
  l: "ل",
  m: "م",
  n: "ن",
  p: "ب",
  q: "ق",
  r: "نق",
  s: "س",
  t: "ت",
  u: "و",
  v: "ف",
  w: "و",
};

/** Standard uppercase number-set symbols read aloud by name in math summaries. */
const NUMBER_SET_NAMES: Record<string, string> = {
  R: "مجموعة الأعداد الحقيقية",
  Q: "مجموعة الأعداد النسبية",
  Z: "مجموعة الأعداد الصحيحة",
  N: "مجموعة الأعداد الطبيعية",
};

const LONE_SET_TOKEN_RE = /^(?:[RQZN]|Q['’′\u0304]|[ℝℚℤℕ])$/;

const LATIN_UNITS: Record<string, string> = {
  km: "كيلومتر",
  m: "متر",
  dm: "ديسيمتر",
  cm: "سنتيمتر",
  mm: "ملليمتر",
  kg: "كيلوجرام",
  g: "جرام",
  mg: "ملليجرام",
  l: "لتر",
  ml: "ملليلتر",
  s: "ثانية",
  min: "دقيقة",
  h: "ساعة",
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

const SYMBOL_WORDS: Record<string, string> = {
  "×": "ضرب",
  "·": "ضرب",
  "*": "ضرب",
  "÷": "مقسوم على",
  "=": "يساوي",
  "≠": "لا يساوي",
  "≤": "أصغر من أو يساوي",
  "≥": "أكبر من أو يساوي",
  "<": "أصغر من",
  ">": "أكبر من",
  "≈": "يساوي تقريباً",
  "+": "زائد",
  "±": "زائد أو ناقص",
  "√": "الجذر التربيعي لـ",
  "∛": "الجذر التكعيبي لـ",
  π: "باي",
  "∞": "ما لا نهاية",
  "∈": "ينتمي إلى",
  "∉": "لا ينتمي إلى",
  "∪": "اتحاد",
  "∩": "تقاطع",
  "⊂": "مجموعة جزئية من",
  "⊄": "ليست مجموعة جزئية من",
  "⊆": "محتواة في أو تساوي",
  "∅": "المجموعة الخالية",
  "ℝ": "مجموعة الأعداد الحقيقية",
  "ℚ": "مجموعة الأعداد النسبية",
  "ℤ": "مجموعة الأعداد الصحيحة",
  "ℕ": "مجموعة الأعداد الطبيعية",
  "°": "درجة",
  "∠": "الزاوية",
  "△": "المثلث",
  "≅": "يطابق",
  "~": "يشابه",
  "%": "في المية",
  "⟶": "ثم",
  "⟵": "ثم",
  "→": "ثم",
  "←": "ثم",
  "⇒": "إذن",
  "⟹": "إذن",
  "∴": "إذن",
};

const SUPERSCRIPTS: Record<string, string> = {
  "²": "تربيع",
  "³": "تكعيب",
  "⁴": "أُس اربعة",
  "⁵": "أُس خمسة",
  "⁶": "أُس ستة",
  "⁻¹": "أُس سالب واحد",
};

const INTERVAL_RE = /([\[\]])\s*([^,;\[\]]+?)\s*[,;،]\s*([^,;\[\]]+?)\s*([\[\]])/g;

function prefixLi(word: string): string {
  const clean = word.trim();
  if (clean.startsWith("ال")) return `لل${clean.slice(2)}`;
  return `ل${clean}`;
}

/** Reads finite or unbounded intervals like "[2, 5[" or "]-∞, 3]" naturally in Arabic. */
function formatInterval(
  leftBracket: string,
  rawLeft: string,
  rawRight: string,
  rightBracket: string
): string {
  const closedLeft = leftBracket === "[";
  const closedRight = rightBracket === "]";
  const leftInf = /∞/.test(rawLeft);
  const rightInf = /∞/.test(rawRight);
  const a = speakMathExpression(rawLeft);
  const b = speakMathExpression(rawRight);
  const toB = prefixLi(b);

  if (leftInf && rightInf) {
    return `الفترة المفتوحة من ${a} ${toB}`;
  }
  if (leftInf && !rightInf) {
    return closedRight
      ? `الفترة من ${a} ${toB}، وتشمل ${b}`
      : `الفترة من ${a} ${toB}، من غير ${b}`;
  }
  if (!leftInf && rightInf) {
    return closedLeft
      ? `الفترة من ${a} ${toB}، وتشمل ${a}`
      : `الفترة من ${a} ${toB}، من غير ${a}`;
  }
  if (closedLeft && closedRight) {
    return `الفترة المغلقة من ${a} ${toB}`;
  }
  if (!closedLeft && !closedRight) {
    return `الفترة المفتوحة من ${a} ${toB}`;
  }
  if (closedLeft) {
    return `الفترة من ${a} ${toB}، تشمل ${a} ومن غير ${b}`;
  }
  return `الفترة من ${a} ${toB}، من غير ${a} وتشمل ${b}`;
}

export function speakMathExpression(rawExpr: string): string {
  let expr = westernDigits(rawExpr).replace(/\s+/g, " ").trim();
  const intervalMap = new Map<string, string>();
  let intervalIdx = 0;
  expr = expr.replace(INTERVAL_RE, (_all, lb: string, left: string, right: string, rb: string) => {
    const token = `\uE000INT${intervalIdx++}\uE001`;
    intervalMap.set(token, formatInterval(lb, left, right, rb));
    return ` ${token} `;
  });
  const trimmedAfterIntervals = expr.trim();
  if (intervalMap.size === 1 && intervalMap.has(trimmedAfterIntervals)) {
    return intervalMap.get(trimmedAfterIntervals)!;
  }
  expr = expr.replace(/(\d),(\d{3})(?!\d)/g, "$1$2").replace(/\s+/g, " ").trim();

  const out: string[] = [];
  const tokenRe =
    /(\uE000INT\d+\uE001)|(\d+(?:\.\d+)?)|(⁻¹|[²³⁴⁵⁶])|(\^)|([A-Za-z]+(?:['’′\u0304])?)|([\u0600-\u06FF]+)|(\s+)|(.)/gu;
  let prevOperand = false; // last emitted token was a number / variable / set / closing bracket
  let prevIsSet = false; // true when last operand represents a set or interval (so "-" means "فرق")
  let m: RegExpExecArray | null;
  let pendingPower = false;
  while ((m = tokenRe.exec(expr))) {
    const [, intervalToken, num, sup, caret, latin, arabic, space, sym] = m;
    if (space) continue;
    if (intervalToken) {
      out.push(intervalMap.get(intervalToken) || "");
      pendingPower = false;
      prevOperand = true;
      prevIsSet = true;
    } else if (num) {
      out.push(pendingPower ? numberToArabicWords(num) : numberToArabicWords(num));
      pendingPower = false;
      prevOperand = true;
      prevIsSet = false;
    } else if (sup) {
      out.push(SUPERSCRIPTS[sup] || "");
      prevOperand = true;
      prevIsSet = false;
    } else if (caret) {
      out.push("أُس");
      pendingPower = true;
      prevOperand = false;
      prevIsSet = false;
    } else if (latin) {
      const hasPrime = /['’′\u0304]$/.test(latin);
      const base = hasPrime ? latin.slice(0, -1) : latin;
      const lower = base.toLowerCase();
      const afterNumber = prevOperand && out.length > 0;
      if (base.length === 1) {
        if (base === "Q" && hasPrime) {
          out.push("مجموعة الأعداد غير النسبية");
          prevIsSet = true;
        } else if (!hasPrime && NUMBER_SET_NAMES[base]) {
          out.push(NUMBER_SET_NAMES[base]);
          prevIsSet = true;
        } else if (hasPrime) {
          const target = NUMBER_SET_NAMES[base] || LETTER_NAMES[lower] || base;
          out.push(`مكملة ${target}`);
          prevIsSet = true;
        } else {
          // a single letter after a number is a unit (5 m) only for l/g/m/s/h; otherwise it is a variable
          const isUnit = afterNumber && LATIN_UNITS[lower] && /^[lgmsh]$/.test(lower) && /\d/.test(expr) && !/[xyz]/.test(lower);
          out.push(isUnit ? LATIN_UNITS[lower] : LETTER_NAMES[lower] || base);
          prevIsSet = !isUnit && /^[A-Z]$/.test(base);
        }
      } else if (!hasPrime && LATIN_UNITS[lower]) {
        out.push(LATIN_UNITS[lower]);
        prevIsSet = false;
      } else {
        const mapped = base.split("").map((c) => LETTER_NAMES[c.toLowerCase()] || c).join(" ");
        out.push(hasPrime ? `مكملة ${mapped}` : mapped);
        prevIsSet = hasPrime;
      }
      prevOperand = true;
    } else if (arabic) {
      if (arabic === "فاي") {
        out.push("المجموعة الخالية");
        prevIsSet = true;
      } else {
        out.push(ARABIC_UNIT_ABBR[arabic] || arabic);
        prevIsSet = false;
      }
      prevOperand = true;
    } else if (sym) {
      if (sym === "-" || sym === "−" || sym === "–") {
        out.push(!prevOperand ? "سالب" : prevIsSet ? "فرق" : "ناقص");
        prevOperand = false;
        prevIsSet = false;
      } else if (sym === "/") {
        out.push("على");
        prevOperand = false;
        prevIsSet = false;
      } else if (sym === ":") {
        out.push("إلى");
        prevOperand = false;
        prevIsSet = false;
      } else if (sym === "(" || sym === "[" || sym === "{") {
        out.push(",");
        prevOperand = false;
        prevIsSet = false;
      } else if (sym === ")" || sym === "]" || sym === "}") {
        out.push(",");
        prevOperand = true;
        prevIsSet = false;
      } else if (sym === "," || sym === "،" || sym === ";") {
        out.push("،");
        prevOperand = false;
        prevIsSet = false;
      } else if (sym === "|") {
        prevOperand = false;
        prevIsSet = false;
      } else if (sym === "!") {
        out.push("مضروب");
        prevOperand = true;
        prevIsSet = false;
      } else if (sym === "∅" || sym === "ℝ" || sym === "ℚ" || sym === "ℤ" || sym === "ℕ") {
        out.push(SYMBOL_WORDS[sym]);
        prevOperand = true;
        prevIsSet = true;
      } else if (SYMBOL_WORDS[sym]) {
        out.push(SYMBOL_WORDS[sym]);
        prevOperand = sym === "°" || sym === "%" || sym === "∞" || sym === "π";
        prevIsSet = false;
      } else if (/[.\u2026]/.test(sym)) {
        out.push("");
        prevOperand = false;
        prevIsSet = false;
      }
      // anything else (stray punctuation) is dropped
    }
  }
  return out
    .join(" ")
    .replace(/\s*،\s*/g, "، ")
    .replace(/\s*,\s*/g, "، ")
    .replace(/(،\s*){2,}/g, "، ")
    .replace(/\s+/g, " ")
    .replace(/^،\s*|\s*،\s*$/g, "")
    .replace(/(لـ|لِـ)\s*،\s*/g, "$1 ")
    .trim();
}

// ---------------------------------------------------------------- text blocks
const HAS_ARABIC = /[\u0600-\u06FF]/;
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{2B50}\u{2B06}\u{2B07}]/gu;
// A run of English words (and the spaces / punctuation between them), e.g. "The cat is on the box."
const LATIN_RUN = /[A-Za-z][A-Za-z0-9'’′\u0304\-]*(?:[\s.,!?;:'’′\u0304\-]+[A-Za-z0-9][A-Za-z0-9'’′\u0304\-]*)*[.!?]?/g;
const MATH_CODE_RE = /[0-9=+×÷√∛²³^<>≤≥≠≈±∈∉∪∩⊂⊄⊆∅∞π\[\]]/;

function isLoneSetToken(t: string): boolean {
  return LONE_SET_TOKEN_RE.test(t.trim());
}

/** Avoids reading "مجموعة الأعداد الحقيقية `R`" as the same phrase twice back-to-back. */
function alreadyEndsWithPhrase(prevText: string, spoken: string): boolean {
  const cleanPrev = prevText.replace(/[.,!؟،:()]+$/g, "").trim();
  return Boolean(cleanPrev && (cleanPrev.endsWith(spoken) || cleanPrev.endsWith(`ال${spoken}`)));
}

/** Converts a short Latin symbol/unit inside math Arabic prose while keeping multi-letter English runs verbatim. */
function speakMathPlainRun(
  before: string,
  run: string
): { spoken: string; trailing: string; isSet: boolean } | null {
  const m = run.trim().match(/^(.+?)([.,!?؟،]*)$/);
  const core = m ? m[1] : run.trim();
  const trailing = m ? m[2] : "";
  if (/^[A-Za-z](?:['’′\u0304])?$/.test(core) || (core.length <= 2 && /^[A-Za-z]+$/.test(core))) {
    if (/\d\s*$/.test(before) && LATIN_UNITS[core.toLowerCase()]) {
      return { spoken: LATIN_UNITS[core.toLowerCase()], trailing, isSet: false };
    }
    return { spoken: speakMathExpression(core), trailing, isSet: isLoneSetToken(core) };
  }
  return null;
}

function cleanArabicChunk(text: string, register: SummarySpeechRegister = "egyptian"): string {
  const cleaned = westernDigits(text)
    .replace(EMOJI_RE, " ")
    .replace(/[﴿﴾«»"“”]/g, " ")
    .replace(/\*\*/g, "")
    .replace(/[⟶⟵→←⇒⟹]/g, "، ثم ")
    .replace(/\bص\s*(\d+)/g, "صفحة $1")
    .replace(/(\d+(?:\.\d+)?)\s*%/g, "$1 في المية")
    .replace(/(\d+(?:[.,]\d+)?)/g, (n) => numberToArabicWords(n))
    .replace(/\s*\/\s*/g, " أو ")
    .replace(/\s+[-–—]+\s+|(?<=[\u0600-\u06FF0-9])-(?=\s)|(?<=\s)-(?=[\u0600-\u06FF])/g, " ")
    .replace(/[_#|~^]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return register === "fusha" ? toSpokenFusha(cleaned, "summary") : cleaned;
}

class Builder {
  pieces: SpeechPiece[] = [];

  speech(lang: "ar" | "en", text: string) {
    const t = text.replace(/\s+/g, " ").trim();
    if (!t) return;
    if (lang === "ar" ? !HAS_ARABIC.test(t) : !/[A-Za-z0-9]/.test(t)) {
      // punctuation only (or digits-only without letters in Arabic): keep as a tiny pause
      if (lang === "ar" && /[\u0600-\u06FF0-9]/.test(t)) {
        /* digits already converted; fall through */
      } else {
        return;
      }
    }
    const last = this.pieces[this.pieces.length - 1];
    if (last && last.kind === "speech" && last.lang === lang) last.text = `${last.text} ${t}`;
    else this.pieces.push({ kind: "speech", lang, text: t });
  }

  pause(ms: number) {
    const last = this.pieces[this.pieces.length - 1];
    if (last && last.kind === "pause") last.ms = Math.max(last.ms, ms);
    else if (last) this.pieces.push({ kind: "pause", ms });
  }
}

function addPlain(b: Builder, text: string, isMathKind: boolean, register: SummarySpeechRegister) {
  let last = 0;
  const re = new RegExp(LATIN_RUN.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const run = m[0];
    const before = text.slice(last, m.index);
    last = m.index + run.length;
    const mathPlain = isMathKind ? speakMathPlainRun(before, run) : null;
    if (mathPlain) {
      const cleanedBefore = cleanArabicChunk(before, register);
      b.speech("ar", cleanedBefore);
      const prev = b.pieces[b.pieces.length - 1];
      const prevText = prev && prev.kind === "speech" && prev.lang === "ar" ? prev.text : "";
      if (mathPlain.isSet && alreadyEndsWithPhrase(prevText, mathPlain.spoken)) {
        if (mathPlain.trailing) b.speech("ar", mathPlain.trailing);
      } else {
        b.speech("ar", `${mathPlain.spoken}${mathPlain.trailing}`);
      }
    } else {
      b.speech("ar", cleanArabicChunk(before, register));
      b.speech("en", run.replace(/\s+/g, " "));
    }
  }
  b.speech("ar", cleanArabicChunk(text.slice(last), register));
}

function addCode(b: Builder, code: string, isMathKind: boolean, register: SummarySpeechRegister) {
  const t = code.trim();
  if (!t) return;
  if (HAS_ARABIC.test(t) && t !== "فاي" && !MATH_CODE_RE.test(t)) {
    // an Arabic phrase or an arrow chain between backticks
    b.speech("ar", cleanArabicChunk(t, register));
    return;
  }
  const englishWords = (t.match(/[A-Za-z]{2,}/g) || []).length;
  if (!isMathKind && /[A-Za-z]/.test(t)) {
    b.speech("en", t);
    return;
  }
  if (isMathKind || t === "فاي" || MATH_CODE_RE.test(t)) {
    const spoken =
      register === "fusha" ? toSpokenFusha(speakMathExpression(t), "summary") : speakMathExpression(t);
    const prev = b.pieces[b.pieces.length - 1];
    const prevText = prev && prev.kind === "speech" ? prev.text : "";
    // avoid repeating a lone symbol/set right after its own Arabic name
    if (
      prev &&
      prev.kind === "speech" &&
      (isLoneSetToken(t) || /^[^\w\s\u0600-\u06FF]$/u.test(t)) &&
      alreadyEndsWithPhrase(prevText, spoken)
    ) {
      return;
    }
    b.speech("ar", spoken);
  } else if (englishWords >= 1) {
    b.speech("en", t);
  } else {
    b.speech("ar", speakMathExpression(t));
  }
}

/** One block of summary text with `code` segments and **emphasis** markers. */
function addBlockText(b: Builder, raw: string, isMathKind: boolean, register: SummarySpeechRegister) {
  const text = (raw || "").replace(/\*\*/g, "");
  for (const paragraph of text.split(/\n+/)) {
    for (const seg of paragraph.split(/(`[^`]*`)/g)) {
      if (!seg) continue;
      if (seg.startsWith("`") && seg.endsWith("`") && seg.length >= 2) addCode(b, seg.slice(1, -1), isMathKind, register);
      else addPlain(b, seg, isMathKind, register);
    }
    b.pause(250);
  }
}

export function buildSummarySpeech(input: { title: string; content: LessonSummaryContent; register?: SummarySpeechRegister }): SpeechPiece[] {
  const { title, content } = input;
  const register = input.register ?? defaultRegister();
  const kind = content.kind || "math";
  const isMath = kind === "math";
  const b = new Builder();
  const section = (heading: string) => {
    b.pause(600);
    b.speech("ar", heading);
    b.pause(450);
  };

  b.speech("ar", "ملخص درس");
  addBlockText(b, title, false, register);
  b.pause(700);

  section("الفكرة ببساطة");
  addBlockText(b, content.idea, isMath, register);

  if (content.vocab && content.vocab.length > 0) {
    section(isMath ? "كلمات مهمة" : "الكلمات المهمة ومعناها");
    for (const v of content.vocab) {
      addBlockText(b, v.word, isMath, register);
      b.pause(200);
      addBlockText(b, v.meaning, isMath, register);
      if (v.example) {
        b.pause(150);
        addBlockText(b, v.example, isMath, register);
      }
      b.pause(450);
    }
  }

  if (content.rules.length > 0) {
    section(isMath ? "القواعد" : "أهم ما نتعلمه");
    content.rules.forEach((r, i) => {
      b.speech("ar", `${isMath || kind === "english" ? "القاعدة" : "المعلومة"} ${register === "fusha" ? fushaIntegerToWords(i + 1) : numberToArabicWords(String(i + 1))}.`);
      b.pause(200);
      addBlockText(b, r.name, isMath, register);
      b.pause(300);
      addBlockText(b, r.statement, isMath, register);
      b.pause(500);
    });
  }

  if (content.examples.length > 0) {
    section("أمثلة");
    content.examples.forEach((ex, i) => {
      b.speech("ar", `${kind === "english" ? "جملة" : "مثال"} ${register === "fusha" ? fushaIntegerToWords(i + 1) : numberToArabicWords(String(i + 1))}.`);
      b.pause(200);
      addBlockText(b, ex.problem, isMath, register);
      for (const s of ex.steps) {
        b.pause(200);
        addBlockText(b, s, isMath, register);
      }
      if (ex.answer) {
        b.pause(300);
        b.speech("ar", isMath ? "الناتج:" : register === "fusha" ? "انتبه:" : "خلّي بالك:");
        addBlockText(b, ex.answer, isMath, register);
      }
      b.pause(500);
    });
  }

  if (content.mistakes.length > 0) {
    section(register === "fusha" ? "أخطاء شائعة انتبه إليها" : "أخطاء شائعة خلّي بالك منها");
    for (const m of content.mistakes) {
      b.speech("ar", register === "fusha" ? "الخطأ:" : "الغلط:");
      addBlockText(b, m.mistake, isMath, register);
      b.pause(250);
      b.speech("ar", register === "fusha" ? "والصواب:" : "والصح:");
      addBlockText(b, m.correction, isMath, register);
      b.pause(500);
    }
  }

  if (content.check.length > 0) {
    section(register === "fusha" ? "اختبر نفسك. فكر في الإجابة قبل أن أقولها" : "اختبر نفسك. فكّر في الإجابة قبل ما أقولها");
    content.check.forEach((q, i) => {
      b.speech("ar", `سؤال ${register === "fusha" ? fushaIntegerToWords(i + 1) : numberToArabicWords(String(i + 1))}.`);
      b.pause(200);
      addBlockText(b, q.question, isMath, register);
      b.pause(3500);
      b.speech("ar", "الإجابة:");
      addBlockText(b, q.answer, isMath, register);
      b.pause(700);
    });
  }

  b.pause(500);
  b.speech("ar", register === "fusha" ? "أحسنت يا بطل! هكذا أنهينا الملخص. بالتوفيق!" : "كده خلصنا الملخص. بالتوفيق!");

  while (b.pieces.length && b.pieces[b.pieces.length - 1].kind === "pause") b.pieces.pop();
  return b.pieces;
}

export function speechText(pieces: SpeechPiece[]): string {
  return pieces
    .map((p) => (p.kind === "speech" ? p.text : ""))
    .filter(Boolean)
    .join(" ");
}

/**
 * Turns inline summary markup (`code` math segments, **bold** emphasis, arrows, and numerals)
 * into fluent natural Egyptian Arabic text while keeping English words inline for unified
 * human-like neural synthesis (ElevenLabs / Gemini 2.5 TTS).
 */
function formatNaturalText(raw: string, isMathKind: boolean, register: SummarySpeechRegister): string {
  const withoutStars = westernDigits((raw || "").replace(/\*\*/g, ""));
  const out: string[] = [];

  for (const seg of withoutStars.split(/(`[^`]*`)/g)) {
    if (!seg) continue;
    if (seg.startsWith("`") && seg.endsWith("`") && seg.length >= 2) {
      const inner = seg.slice(1, -1).trim();
      if (!inner) continue;
      if (HAS_ARABIC.test(inner) && inner !== "فاي" && !MATH_CODE_RE.test(inner)) {
        out.push(cleanArabicChunk(inner, register));
      } else if (!isMathKind && /[A-Za-z]{2,}/.test(inner) && !MATH_CODE_RE.test(inner)) {
        out.push(inner.replace(EMOJI_RE, " ").replace(/\s+/g, " ").trim());
      } else if (isMathKind || inner === "فاي" || MATH_CODE_RE.test(inner)) {
        const spoken =
          register === "fusha"
            ? toSpokenFusha(speakMathExpression(inner), "summary")
            : speakMathExpression(inner);
        const lastOut = out[out.length - 1] || "";
        if (
          (isLoneSetToken(inner) || /^[^\w\s\u0600-\u06FF]$/u.test(inner)) &&
          alreadyEndsWithPhrase(lastOut, spoken)
        ) {
          continue;
        }
        out.push(spoken);
      } else {
        out.push(inner.replace(/\s+/g, " ").trim());
      }
      continue;
    }

    // Preserve multi-letter English runs verbatim, convert math tokens/digits in Arabic segments
    let last = 0;
    const re = new RegExp(LATIN_RUN.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(seg))) {
      const run = m[0];
      const before = seg.slice(last, m.index);
      last = m.index + run.length;
      if (before) out.push(cleanArabicChunk(before, register));
      const mathPlain = isMathKind ? speakMathPlainRun(before, run) : null;
      if (mathPlain) {
        const lastOut = out[out.length - 1] || "";
        if (mathPlain.isSet && alreadyEndsWithPhrase(lastOut, mathPlain.spoken)) {
          if (mathPlain.trailing) out.push(mathPlain.trailing);
        } else {
          out.push(`${mathPlain.spoken}${mathPlain.trailing}`);
        }
      } else {
        out.push(run.trim().replace(/\s+/g, " "));
      }
    }
    const tail = seg.slice(last);
    if (tail) out.push(cleanArabicChunk(tail, register));
  }

  const joined = out
    .filter(Boolean)
    .join(" ")
    .replace(/\s+([،.!؟])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  // English terms inside Arabic prose become Arabic spoken forms; a lone
  // English vocab word stays English (see spoken-fusha glossary guard).
  return register === "fusha" ? toSpokenFusha(joined, "summary") : joined;
}

/**
 * Builds warm, conversational spoken blocks for human-like neural synthesis
 * (Phonon / `eleven_v3` / Gemini TTS): simple Fusha throughout — templates
 * and encouragement included — when the Fusha register is on. English terms
 * stay inline inside the same flow.
 */
export function buildNaturalSummaryBlocks(input: {
  title: string;
  content: LessonSummaryContent;
  register?: SummarySpeechRegister;
}): NaturalSpeechBlock[] {
  const { title, content } = input;
  const register = input.register ?? defaultRegister();
  const kind = content.kind || "math";
  const isMath = kind === "math";
  const blocks: NaturalSpeechBlock[] = [];

  const pushBlock = (rawParts: Array<string | undefined | null>, pauseAfterMs = 400) => {
    const joined = rawParts
      .map((p) => (p || "").replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join(" ")
      .trim();
    if (!joined) return;
    if (!/[A-Za-z0-9\u0621-\u063A\u0641-\u064A\u0671-\u06D3]/.test(joined)) return;
    blocks.push({ text: joined, pauseAfterMs });
  };

  const fusha = register === "fusha";
  const num = (n: number) => (fusha ? fushaIntegerToWords(n) : numberToArabicWords(String(n)));
  const cleanTitle = formatNaturalText(title, false, register);
  pushBlock(
    [
      fusha
        ? cleanTitle
          ? `أهلًا بك يا بطل! اليوم سنراجع معًا ملخص درس: ${cleanTitle}.`
          : "أهلًا بك يا بطل! اليوم سنراجع معًا ملخص الدرس."
        : cleanTitle
          ? `أهلاً يا بطل! النهارده هنراجع مع بعض ملخص درس: ${cleanTitle}.`
          : "أهلاً يا بطل! النهارده هنراجع مع بعض ملخص الدرس.",
    ],
    500
  );

  const ideaText = formatNaturalText(content.idea, isMath, register);
  if (ideaText) {
    pushBlock([`الفكرة ببساطة: ${ideaText}`], 450);
  }

  if (content.vocab && content.vocab.length > 0) {
    const vocabLines = content.vocab
      .map((v) => {
        const w = formatNaturalText(v.word, isMath, register);
        const meaning = formatNaturalText(v.meaning, isMath, register);
        const ex = v.example ? formatNaturalText(v.example, isMath, register) : "";
        if (!w && !meaning) return "";
        return `${w}${meaning ? `، ومعناها ${meaning}` : ""}${ex ? `. ومثال عليها: ${ex}` : ""}.`;
      })
      .filter(Boolean);

    if (vocabLines.length > 0) {
      for (let i = 0; i < vocabLines.length; i += 4) {
        const chunk = vocabLines.slice(i, i + 4);
        const prefix = i === 0 ? (fusha ? "هيا نراجع أهم الكلمات ومعانيها: " : "تعالى نراجع أهم الكلمات ومعناها: ") : "";
        pushBlock([`${prefix}${chunk.join(" ")}`], 450);
      }
    }
  }

  if (content.rules && content.rules.length > 0) {
    const ruleLines = content.rules
      .map((r, idx) => {
        const label = isMath || kind === "english" ? "القاعدة" : "المعلومة";
        const name = formatNaturalText(r.name, isMath, register);
        const stmt = formatNaturalText(r.statement, isMath, register);
        return `${label} ${num(idx + 1)}: ${name}${stmt ? `. ${stmt}` : ""}`;
      })
      .filter(Boolean);

    if (ruleLines.length > 0) {
      pushBlock([fusha ? "أهم النقاط والقواعد التي يجب أن نركز عليها:" : "أهم النقاط والقواعد اللي لازم نركّز عليها:", ...ruleLines], 450);
    }
  }

  if (content.examples && content.examples.length > 0) {
    content.examples.forEach((ex, idx) => {
      const label = kind === "english" ? "جملة" : "مثال";
      const problem = formatNaturalText(ex.problem, isMath, register);
      const steps = ex.steps.map((s) => formatNaturalText(s, isMath, register)).filter(Boolean);
      const ans = ex.answer
        ? `${isMath ? "والناتج هو:" : fusha ? "وانتبه:" : "وخلي بالك:"} ${formatNaturalText(ex.answer, isMath, register)}`
        : "";
      const lead = idx === 0 ? (fusha ? "هيا نشاهد أمثلة معًا! " : "تعالى نشوف أمثلة مع بعض! ") : "";
      pushBlock([`${lead}${label} ${num(idx + 1)}: ${problem}`, ...steps, ans], 450);
    });
  }

  if (content.mistakes && content.mistakes.length > 0) {
    const mistakeLines = content.mistakes.map((m) => {
      const wrong = formatNaturalText(m.mistake, isMath, register);
      const right = formatNaturalText(m.correction, isMath, register);
      return fusha
        ? `الخطأ الشائع أن نقول: ${wrong}. والصواب هو: ${right}.`
        : `الغلط الشائع إننا نقول: ${wrong}. والصح هو: ${right}.`;
    });
    pushBlock([fusha ? "انتبه إلى الأخطاء الشائعة التالية:" : "خلّي بالك من الأخطاء الشائعة دي:", ...mistakeLines], 450);
  }

  if (content.check && content.check.length > 0) {
    pushBlock([fusha ? "والآن اختبر نفسك! فكر قليلًا قبل أن أخبرك بالإجابة:" : "ودلوقتي اختبر نفسك! فكّر شوية قبل ما أقولك الإجابة:"], 350);
    content.check.forEach((q, idx) => {
      const qText = formatNaturalText(q.question, isMath, register);
      const aText = formatNaturalText(q.answer, isMath, register);
      pushBlock([`السؤال ${num(idx + 1)}: ${qText}`], 2500);
      pushBlock([`الإجابة هي: ${aText}`], 550);
    });
  }

  pushBlock([fusha ? "أحسنت يا بطل! هكذا أنهينا الملخص. بالتوفيق!" : "برافو عليك يا بطل! كده خلّصنا الملخص. بالتوفيق!"], 0);
  return blocks;
}
