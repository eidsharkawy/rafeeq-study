/**
 * Turns a lesson summary into a spoken script: a list of Arabic / English speech pieces and pauses.
 * Pure helpers, no app imports and no non-erasable TypeScript syntax, so Node can run it directly
 * (scripts/test-summary-speech.ts) and the server can reuse it. Arabic is spoken with the Egyptian
 * voice, Latin text (English words, sentences) with an English voice, and math is read out in words.
 */
import type { LessonSummaryContent } from "./lesson-summary-core.ts";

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
  "⊂": "محتواة في",
  "⊄": "غير محتواة في",
  "⊆": "محتواة في أو تساوي",
  "∅": "المجموعة الخالية",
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

/** Reads an interval like "[2, 5[" or "]-∞, 3]" aloud. */
function speakInterval(expr: string): string | null {
  const m = expr.trim().match(/^([\[\]])\s*([^,;\[\]]+?)\s*[,;،]\s*([^,;\[\]]+?)\s*([\[\]])$/);
  if (!m) return null;
  const closedLeft = m[1] === "[";
  const closedRight = m[4] === "]";
  const a = speakMathExpression(m[2]);
  const b = speakMathExpression(m[3]);
  const left = closedLeft ? `تشمل ${a}` : `من غير ${a}`;
  const right = closedRight ? `وتشمل ${b}` : `ومن غير ${b}`;
  return `من ${a} إلى ${b}، ${left} ${right}`;
}

export function speakMathExpression(rawExpr: string): string {
  let expr = westernDigits(rawExpr).replace(/\s+/g, " ").trim();
  const interval = speakInterval(expr);
  if (interval) return interval;
  expr = expr.replace(/(\d),(\d{3})(?!\d)/g, "$1$2");

  const out: string[] = [];
  const tokenRe = /(\d+(?:\.\d+)?)|(⁻¹|[²³⁴⁵⁶])|(\^)|([A-Za-z]+)|([\u0600-\u06FF]+)|(\s+)|(.)/gu;
  let prevOperand = false; // last emitted token was a number / variable / closing bracket
  let m: RegExpExecArray | null;
  let pendingPower = false;
  while ((m = tokenRe.exec(expr))) {
    const [, num, sup, caret, latin, arabic, space, sym] = m;
    if (space) continue;
    if (num) {
      out.push(pendingPower ? numberToArabicWords(num) : numberToArabicWords(num));
      pendingPower = false;
      prevOperand = true;
    } else if (sup) {
      out.push(SUPERSCRIPTS[sup] || "");
      prevOperand = true;
    } else if (caret) {
      out.push("أُس");
      pendingPower = true;
      prevOperand = false;
    } else if (latin) {
      const lower = latin.toLowerCase();
      const afterNumber = prevOperand && out.length > 0;
      if (latin.length === 1) {
        // a single letter after a number is a unit (5 m) only for l/g/m/s/h; otherwise it is a variable
        out.push(afterNumber && LATIN_UNITS[lower] && /^[lgmsh]$/.test(lower) && /\d/.test(expr) && !/[xyz]/.test(lower) ? LATIN_UNITS[lower] : LETTER_NAMES[lower] || latin);
      } else if (LATIN_UNITS[lower]) {
        out.push(LATIN_UNITS[lower]);
      } else {
        out.push(latin.split("").map((c) => LETTER_NAMES[c.toLowerCase()] || c).join(" "));
      }
      prevOperand = true;
    } else if (arabic) {
      out.push(ARABIC_UNIT_ABBR[arabic] || arabic);
      prevOperand = true;
    } else if (sym) {
      if (sym === "-" || sym === "−" || sym === "–") {
        out.push(prevOperand ? "ناقص" : "سالب");
        prevOperand = false;
      } else if (sym === "/") {
        out.push("على");
        prevOperand = false;
      } else if (sym === ":") {
        out.push("إلى");
        prevOperand = false;
      } else if (sym === "(" || sym === "[" || sym === "{") {
        out.push(",");
        prevOperand = false;
      } else if (sym === ")" || sym === "]" || sym === "}") {
        out.push(",");
        prevOperand = true;
      } else if (sym === "," || sym === "،" || sym === ";") {
        out.push("،");
        prevOperand = false;
      } else if (sym === "|") {
        prevOperand = false;
      } else if (sym === "!") {
        out.push("مضروب");
        prevOperand = true;
      } else if (SYMBOL_WORDS[sym]) {
        out.push(SYMBOL_WORDS[sym]);
        prevOperand = sym === "°" || sym === "%" || sym === "∞" || sym === "π";
      } else if (/[.\u2026]/.test(sym)) {
        out.push("");
        prevOperand = false;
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
const LATIN_RUN = /[A-Za-z][A-Za-z0-9'’\-]*(?:[\s.,!?;:'’\-]+[A-Za-z0-9][A-Za-z0-9'’\-]*)*[.!?]?/g;

function cleanArabicChunk(text: string): string {
  return westernDigits(text)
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

function addPlain(b: Builder, text: string, isMathKind: boolean) {
  let last = 0;
  const re = new RegExp(LATIN_RUN.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const run = m[0];
    const before = text.slice(last, m.index);
    last = m.index + run.length;
    const isSingleLetter = /^[A-Za-z]$/.test(run.trim());
    if (isMathKind && (isSingleLetter || run.trim().length <= 2)) {
      b.speech("ar", cleanArabicChunk(before));
      b.speech("ar", speakMathExpression(run));
    } else {
      b.speech("ar", cleanArabicChunk(before));
      b.speech("en", run.replace(/\s+/g, " "));
    }
  }
  b.speech("ar", cleanArabicChunk(text.slice(last)));
}

function addCode(b: Builder, code: string, isMathKind: boolean) {
  const t = code.trim();
  if (!t) return;
  if (HAS_ARABIC.test(t) && !/[0-9=+×÷√²³^]/.test(t)) {
    // an Arabic phrase or an arrow chain between backticks
    b.speech("ar", cleanArabicChunk(t));
    return;
  }
  const englishWords = (t.match(/[A-Za-z]{2,}/g) || []).length;
  if (!isMathKind && /[A-Za-z]/.test(t)) {
    b.speech("en", t);
    return;
  }
  if (isMathKind || /[0-9=+×÷√²³^<>≤≥∈∪∩]/.test(t)) {
    const spoken = speakMathExpression(t);
    // a lone symbol right after its own name ("تقاطع ∩") would be said twice
    const prev = b.pieces[b.pieces.length - 1];
    if (/^[^\w\s\u0600-\u06FF]$/u.test(t) && prev && prev.kind === "speech" && (prev.text.endsWith(spoken) || prev.text.endsWith(`ال${spoken}`))) return;
    b.speech("ar", spoken);
  } else if (englishWords >= 1) {
    b.speech("en", t);
  } else {
    b.speech("ar", speakMathExpression(t));
  }
}

/** One block of summary text with `code` segments and **emphasis** markers. */
function addBlockText(b: Builder, raw: string, isMathKind: boolean) {
  const text = (raw || "").replace(/\*\*/g, "");
  for (const paragraph of text.split(/\n+/)) {
    for (const seg of paragraph.split(/(`[^`]*`)/g)) {
      if (!seg) continue;
      if (seg.startsWith("`") && seg.endsWith("`") && seg.length >= 2) addCode(b, seg.slice(1, -1), isMathKind);
      else addPlain(b, seg, isMathKind);
    }
    b.pause(250);
  }
}

export function buildSummarySpeech(input: { title: string; content: LessonSummaryContent }): SpeechPiece[] {
  const { title, content } = input;
  const kind = content.kind || "math";
  const isMath = kind === "math";
  const b = new Builder();
  const section = (heading: string) => {
    b.pause(600);
    b.speech("ar", heading);
    b.pause(450);
  };

  b.speech("ar", "ملخص درس");
  addBlockText(b, title, false);
  b.pause(700);

  section("الفكرة ببساطة");
  addBlockText(b, content.idea, isMath);

  if (content.vocab && content.vocab.length > 0) {
    section(isMath ? "كلمات مهمة" : "الكلمات المهمة ومعناها");
    for (const v of content.vocab) {
      addBlockText(b, v.word, false);
      b.pause(200);
      addBlockText(b, v.meaning, false);
      if (v.example) {
        b.pause(150);
        addBlockText(b, v.example, false);
      }
      b.pause(450);
    }
  }

  if (content.rules.length > 0) {
    section(isMath ? "القواعد" : "أهم ما نتعلمه");
    content.rules.forEach((r, i) => {
      b.speech("ar", `${isMath || kind === "english" ? "القاعدة" : "المعلومة"} ${numberToArabicWords(String(i + 1))}.`);
      b.pause(200);
      addBlockText(b, r.name, isMath);
      b.pause(300);
      addBlockText(b, r.statement, isMath);
      b.pause(500);
    });
  }

  if (content.examples.length > 0) {
    section("أمثلة");
    content.examples.forEach((ex, i) => {
      b.speech("ar", `${kind === "english" ? "جملة" : "مثال"} ${numberToArabicWords(String(i + 1))}.`);
      b.pause(200);
      addBlockText(b, ex.problem, isMath);
      for (const s of ex.steps) {
        b.pause(200);
        addBlockText(b, s, isMath);
      }
      if (ex.answer) {
        b.pause(300);
        b.speech("ar", isMath ? "الناتج:" : "خلّي بالك:");
        addBlockText(b, ex.answer, isMath);
      }
      b.pause(500);
    });
  }

  if (content.mistakes.length > 0) {
    section("أخطاء شائعة خلّي بالك منها");
    for (const m of content.mistakes) {
      b.speech("ar", "الغلط:");
      addBlockText(b, m.mistake, isMath);
      b.pause(250);
      b.speech("ar", "والصح:");
      addBlockText(b, m.correction, isMath);
      b.pause(500);
    }
  }

  if (content.check.length > 0) {
    section("اختبر نفسك. فكّر في الإجابة قبل ما أقولها");
    content.check.forEach((q, i) => {
      b.speech("ar", `سؤال ${numberToArabicWords(String(i + 1))}.`);
      b.pause(200);
      addBlockText(b, q.question, isMath);
      b.pause(3500);
      b.speech("ar", "الإجابة:");
      addBlockText(b, q.answer, isMath);
      b.pause(700);
    });
  }

  b.pause(500);
  b.speech("ar", "كده خلصنا الملخص. بالتوفيق!");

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
function formatNaturalText(raw: string, isMathKind: boolean): string {
  const withoutStars = westernDigits((raw || "").replace(/\*\*/g, ""));
  const out: string[] = [];

  for (const seg of withoutStars.split(/(`[^`]*`)/g)) {
    if (!seg) continue;
    if (seg.startsWith("`") && seg.endsWith("`") && seg.length >= 2) {
      const inner = seg.slice(1, -1).trim();
      if (!inner) continue;
      if (HAS_ARABIC.test(inner) && !/[0-9=+×÷√²³^]/.test(inner)) {
        out.push(cleanArabicChunk(inner));
      } else if (!isMathKind && /[A-Za-z]{2,}/.test(inner) && !/[0-9=+×÷√²³^<>≤≥∈∪∩]/.test(inner)) {
        out.push(inner.replace(EMOJI_RE, " ").replace(/\s+/g, " ").trim());
      } else if (isMathKind || /[0-9=+×÷√²³^<>≤≥∈∪∩]/.test(inner)) {
        out.push(speakMathExpression(inner));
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
      if (before) out.push(cleanArabicChunk(before));
      const trimmedRun = run.trim();
      if (isMathKind && trimmedRun.length <= 2 && /^[A-Za-z]+$/.test(trimmedRun)) {
        out.push(speakMathExpression(trimmedRun));
      } else {
        out.push(trimmedRun.replace(/\s+/g, " "));
      }
    }
    const tail = seg.slice(last);
    if (tail) out.push(cleanArabicChunk(tail));
  }

  return out
    .filter(Boolean)
    .join(" ")
    .replace(/\s+([،.!؟])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Builds warm, conversational Egyptian Arabic blocks for human-like neural synthesis
 * (`eleven_v3` / Gemini TTS). English terms stay inline inside the same flow.
 */
export function buildNaturalSummaryBlocks(input: {
  title: string;
  content: LessonSummaryContent;
}): NaturalSpeechBlock[] {
  const { title, content } = input;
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

  const cleanTitle = formatNaturalText(title, false);
  pushBlock(
    [cleanTitle ? `أهلاً يا بطل! النهارده هنراجع مع بعض ملخص درس: ${cleanTitle}.` : "أهلاً يا بطل! النهارده هنراجع مع بعض ملخص الدرس."],
    500
  );

  const ideaText = formatNaturalText(content.idea, isMath);
  if (ideaText) {
    pushBlock([`الفكرة ببساطة: ${ideaText}`], 450);
  }

  if (content.vocab && content.vocab.length > 0) {
    const vocabLines = content.vocab
      .map((v) => {
        const w = formatNaturalText(v.word, false);
        const meaning = formatNaturalText(v.meaning, false);
        const ex = v.example ? formatNaturalText(v.example, false) : "";
        if (!w && !meaning) return "";
        return `${w}${meaning ? `، ومعناها ${meaning}` : ""}${ex ? `. ومثال عليها: ${ex}` : ""}.`;
      })
      .filter(Boolean);

    if (vocabLines.length > 0) {
      for (let i = 0; i < vocabLines.length; i += 4) {
        const chunk = vocabLines.slice(i, i + 4);
        const prefix = i === 0 ? "تعالى نراجع أهم الكلمات ومعناها: " : "";
        pushBlock([`${prefix}${chunk.join(" ")}`], 450);
      }
    }
  }

  if (content.rules && content.rules.length > 0) {
    const ruleLines = content.rules
      .map((r, idx) => {
        const label = isMath || kind === "english" ? "القاعدة" : "المعلومة";
        const name = formatNaturalText(r.name, isMath);
        const stmt = formatNaturalText(r.statement, isMath);
        return `${label} ${numberToArabicWords(String(idx + 1))}: ${name}${stmt ? `. ${stmt}` : ""}`;
      })
      .filter(Boolean);

    if (ruleLines.length > 0) {
      pushBlock(["أهم النقاط والقواعد اللي لازم نركّز عليها:", ...ruleLines], 450);
    }
  }

  if (content.examples && content.examples.length > 0) {
    content.examples.forEach((ex, idx) => {
      const label = kind === "english" ? "جملة" : "مثال";
      const problem = formatNaturalText(ex.problem, isMath);
      const steps = ex.steps.map((s) => formatNaturalText(s, isMath)).filter(Boolean);
      const ans = ex.answer
        ? `${isMath ? "والناتج هو:" : "وخلي بالك:"} ${formatNaturalText(ex.answer, isMath)}`
        : "";
      const lead = idx === 0 ? "تعالى نشوف أمثلة مع بعض! " : "";
      pushBlock([`${lead}${label} ${numberToArabicWords(String(idx + 1))}: ${problem}`, ...steps, ans], 450);
    });
  }

  if (content.mistakes && content.mistakes.length > 0) {
    const mistakeLines = content.mistakes.map((m) => {
      const wrong = formatNaturalText(m.mistake, isMath);
      const right = formatNaturalText(m.correction, isMath);
      return `الغلط الشائع إننا نقول: ${wrong}. والصح هو: ${right}.`;
    });
    pushBlock(["خلّي بالك من الأخطاء الشائعة دي:", ...mistakeLines], 450);
  }

  if (content.check && content.check.length > 0) {
    pushBlock(["ودلوقتي اختبر نفسك! فكّر شوية قبل ما أقولك الإجابة:"], 350);
    content.check.forEach((q, idx) => {
      const qText = formatNaturalText(q.question, isMath);
      const aText = formatNaturalText(q.answer, isMath);
      pushBlock([`السؤال ${numberToArabicWords(String(idx + 1))}: ${qText}`], 2500);
      pushBlock([`الإجابة هي: ${aText}`], 550);
    });
  }

  pushBlock(["برافو عليك يا بطل! كده خلّصنا الملخص. بالتوفيق!"], 0);
  return blocks;
}
