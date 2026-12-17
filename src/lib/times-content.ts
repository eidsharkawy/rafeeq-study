/**
 * Multiplication-table content, generated entirely in code (no AI, no stored content).
 * Pure functions only, so the browser and the server use the same rules.
 */

export const TABLE_MIN = 2;
export const TABLE_MAX = 12;
export const MULTIPLIER_MAX = 12;
export const TABLES: number[] = Array.from({ length: TABLE_MAX - TABLE_MIN + 1 }, (_, i) => TABLE_MIN + i);

/** A table (and the final test) counts as mastered only at 100% correct, with an average answer time under MASTERY_AVG_MS. */
export const MASTERY_ACCURACY = 1;
export const MASTERY_AVG_MS = 3000;
export const TABLE_TEST_SIZE = 12;
export const FINAL_TEST_SIZE = 36;
export const SPEED_SECONDS = 60;
/** Spaced-review ladder for a missed fact: tomorrow, 3 days, a week, then 14 and 30 before it clears. */
export const REVIEW_DAYS = [1, 3, 7, 14, 30] as const;

export interface Fact {
  a: number;
  b: number;
}

export const factKey = (f: Fact) => `${f.a}x${f.b}`;
export const factAudioSrc = (f: Fact) => `/audio/times/${factKey(f)}.mp3`;
export const factAnswer = (f: Fact) => f.a * f.b;

export function isValidFact(a: number, b: number): boolean {
  return (
    Number.isInteger(a) &&
    Number.isInteger(b) &&
    a >= TABLE_MIN &&
    a <= TABLE_MAX &&
    b >= 1 &&
    b <= MULTIPLIER_MAX
  );
}

export function isMastered(correct: number, total: number, avgMs: number): boolean {
  if (total <= 0) return false;
  return correct / total >= MASTERY_ACCURACY && avgMs < MASTERY_AVG_MS;
}

export function shuffle<T>(items: T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function tableFacts(n: number): Fact[] {
  return Array.from({ length: MULTIPLIER_MAX }, (_, i) => ({ a: n, b: i + 1 }));
}

/** Test for one table: each of the 12 facts exactly once, shuffled. */
export function buildTableTest(n: number): Fact[] {
  return shuffle(tableFacts(n));
}

/** Mixed questions from a set of tables (multiplier 2..12 so the "×1" gimmes don't pad scores). */
export function buildMixed(tables: number[], count: number): Fact[] {
  const pool: Fact[] = [];
  for (const a of tables) for (let b = 2; b <= MULTIPLIER_MAX; b++) pool.push({ a, b });
  const out: Fact[] = [];
  let bag = shuffle(pool);
  while (out.length < count) {
    if (bag.length === 0) bag = shuffle(pool);
    const next = bag.pop()!;
    if (out.length > 0 && out[out.length - 1].a === next.a && out[out.length - 1].b === next.b) continue;
    out.push(next);
  }
  return out;
}

/** Comprehensive test: 36 distinct facts spread across all tables. */
export function buildFinalTest(): Fact[] {
  const pool: Fact[] = [];
  for (const a of TABLES) for (let b = 2; b <= MULTIPLIER_MAX; b++) pool.push({ a, b });
  return shuffle(pool).slice(0, FINAL_TEST_SIZE);
}

// ---------- Arabic number words (used for hearing the table) ----------

const ONES = ["صفر", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة", "أحد عشر", "اثنا عشر"];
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
const TEENS: Record<number, string> = {
  13: "ثلاثة عشر",
  14: "أربعة عشر",
  15: "خمسة عشر",
  16: "ستة عشر",
  17: "سبعة عشر",
  18: "ثمانية عشر",
  19: "تسعة عشر",
};

export function arabicNumberWords(n: number): string {
  if (n <= 12) return ONES[n];
  if (n < 20) return TEENS[n];
  if (n < 100) {
    const tens = Math.floor(n / 10) * 10;
    const unit = n % 10;
    return unit === 0 ? TENS[tens] : `${ONES[unit]} و${TENS[tens]}`;
  }
  if (n === 100) return "مئة";
  if (n < 200) return n === 100 ? "مئة" : `مئة و${arabicNumberWords(n - 100)}`;
  return String(n);
}

export function factSpeech(f: Fact): string {
  return `${arabicNumberWords(f.a)} في ${arabicNumberWords(f.b)} يساوي ${arabicNumberWords(factAnswer(f))}`;
}

export function factSpeechEnglish(f: Fact): string {
  return `${f.a} times ${f.b} equals ${factAnswer(f)}`;
}

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
/** The app shows Western digits everywhere, so Arabic-Indic digits in the text below are normalised. */
export function westernDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}
function toArabicDigits(n: number | string): string {
  return String(n);
}

// ---------- Step 2: find the pattern ----------

export interface PatternQuestion {
  id: string;
  prompt: string;
  options: number[] | string[];
  answer: number | string;
  /** Short explanation shown after answering. */
  explain: string;
}

export function patternTip(n: number): string {
  return westernDigits(rawPatternTip(n));
}

function rawPatternTip(n: number): string {
  switch (n) {
    case 2:
      return "كل نواتج جدول ٢ أعداد زوجية، وكل رقم بيزيد ٢ عن اللي قبله.";
    case 3:
      return "كل رقم بيزيد ٣ عن اللي قبله، ومجموع أرقام الناتج بيطلع ٣ أو ٦ أو ٩.";
    case 4:
      return "جدول ٤ هو ضعف جدول ٢. ولو ضاعفت ٢×٢ تاني بتحصل على ×٤.";
    case 5:
      return "نواتج جدول ٥ بتنتهي بـ ٥ أو ٠ بالتبادل.";
    case 6:
      return "نواتج جدول ٦ كلها زوجية، ورقم الآحاد بيتكرر كل ٥ خطوات (٦ ٢ ٨ ٤ ٠).";
    case 7:
      return "جدول ٧ مفيهوش قاعدة سهلة، بس ٧×٧=٤٩ و٧×٨=٥٦ — افتكر «٥٦ = ٧ × ٨» بتسلسل ٥-٦-٧-٨.";
    case 8:
      return "جدول ٨ هو ضعف جدول ٤، وآحاد النواتج ٨ ٦ ٤ ٢ ٠ بتنزل ٢ ٢.";
    case 9:
      return "في جدول ٩: مجموع أرقام الناتج دايماً ٩، وخانة العشرات بتزيد ١ والآحاد بتنقص ١.";
    case 10:
      return "جدول ١٠: حط صفر على يمين العدد.";
    case 11:
      return "جدول ١١ لحد ٩: كرر الرقم مرتين (١١×٣=٣٣).";
    case 12:
      return "جدول ١٢ = جدول ١٠ + جدول ٢ (١٢×٤ = ٤٠ + ٨ = ٤٨).";
    default:
      return "";
  }
}

function numOptions(correct: number, step: number): number[] {
  const set = new Set<number>([correct]);
  const candidates = [correct + step, correct - step, correct + 1, correct - 1, correct + 2, correct + step * 2];
  for (const c of candidates) {
    if (set.size >= 4) break;
    if (c > 0) set.add(c);
  }
  let extra = 3;
  while (set.size < 4) set.add(correct + extra++);
  return shuffle(Array.from(set));
}

/** Five pattern questions for table n, generated from the table itself. */
export function buildPatternQuestions(n: number): PatternQuestion[] {
  return rawPatternQuestions(n).map((q) => ({
    ...q,
    prompt: westernDigits(q.prompt),
    options: (q.options as Array<number | string>).map((o) => (typeof o === "string" ? westernDigits(o) : o)) as number[] | string[],
    answer: typeof q.answer === "string" ? westernDigits(q.answer) : q.answer,
    explain: westernDigits(q.explain),
  }));
}

function rawPatternQuestions(n: number): PatternQuestion[] {
  const qs: PatternQuestion[] = [];
  qs.push({
    id: "diff",
    prompt: `في جدول ${toArabicDigits(n)}، كل ناتج بيزيد عن اللي قبله بقد إيه؟`,
    options: shuffle(Array.from(new Set([n, n + 1, n + 2, n > 1 ? n - 1 : n + 3]))),
    answer: n,
    explain: `بنعد بالقفز ${toArabicDigits(n)} في كل مرة.`,
  });
  const k = 2 + Math.floor(Math.random() * 3); // blank in 3rd..5th position of the sequence
  const seq = [1, 2, 3, 4, 5, 6].map((i) => n * i);
  qs.push({
    id: "seq",
    prompt: `كمّل: ${seq
      .map((v, i) => (i === k ? "؟" : toArabicDigits(v)))
      .join("، ")}`,
    options: numOptions(seq[k], n),
    answer: seq[k],
    explain: `${toArabicDigits(seq[k - 1])} + ${toArabicDigits(n)} = ${toArabicDigits(seq[k])}.`,
  });
  const b2 = 5 + Math.floor(Math.random() * 6); // 5..10
  qs.push({
    id: "next",
    prompt: `لو ${toArabicDigits(n)} × ${toArabicDigits(b2)} = ${toArabicDigits(n * b2)}، يبقى ${toArabicDigits(n)} × ${toArabicDigits(b2 + 1)} = ؟`,
    options: numOptions(n * (b2 + 1), n),
    answer: n * (b2 + 1),
    explain: `زوّد ${toArabicDigits(n)} على ${toArabicDigits(n * b2)}.`,
  });
  const b3 = 3 + Math.floor(Math.random() * 8);
  qs.push({
    id: "swap",
    prompt: `${toArabicDigits(b3)} × ${toArabicDigits(n)} بتساوي كام؟`,
    options: numOptions(n * b3, n),
    answer: n * b3,
    explain: `الضرب إبدالي: ${toArabicDigits(b3)} × ${toArabicDigits(n)} هي نفسها ${toArabicDigits(n)} × ${toArabicDigits(b3)}.`,
  });
  const b4 = 2 + Math.floor(Math.random() * 6); // 2..7
  if (n === 5) {
    qs.push({
      id: "digit",
      prompt: "نواتج جدول ٥ بتنتهي بإيه؟",
      options: shuffle(["٥ أو ٠", "٢ أو ٤", "١ أو ٩", "٣ أو ٧"]),
      answer: "٥ أو ٠",
      explain: "٥، ١٠، ١٥، ٢٠ ... آخرها ٥ أو ٠.",
    });
  } else if (n === 10) {
    qs.push({
      id: "digit",
      prompt: `${toArabicDigits(10)} × ${toArabicDigits(b4)} = ؟`,
      options: shuffle([b4 * 10, b4 * 10 + 10, b4, b4 * 100]),
      answer: b4 * 10,
      explain: "بنحط صفر على يمين العدد.",
    });
  } else if (n % 2 === 0) {
    qs.push({
      id: "digit",
      prompt: `ناتج ${toArabicDigits(n)} × ${toArabicDigits(b4)} عدد...`,
      options: shuffle(["زوجي", "فردي"]),
      answer: "زوجي",
      explain: "أي عدد زوجي × أي عدد = ناتج زوجي.",
    });
  } else if (n === 9) {
    qs.push({
      id: "digit",
      prompt: `مجموع أرقام ناتج ${toArabicDigits(9)} × ${toArabicDigits(b4)} (${toArabicDigits(9 * b4)}) يساوي؟`,
      options: shuffle(["٩", "٨", "١٠", "٧"]),
      answer: "٩",
      explain: "في جدول ٩ مجموع أرقام الناتج دايماً ٩.",
    });
  } else {
    const even = b4 % 2 === 0;
    qs.push({
      id: "digit",
      prompt: `ناتج ${toArabicDigits(n)} × ${toArabicDigits(b4)} عدد...`,
      options: shuffle(["زوجي", "فردي"]),
      answer: even ? "زوجي" : "فردي",
      explain: "فردي × زوجي = زوجي، وفردي × فردي = فردي.",
    });
  }
  return qs;
}

// ---------- Step 3: fill in the blanks ----------

export interface BlankRow {
  b: number;
  /** Which part is hidden: the product, or the multiplier. */
  hide: "product" | "multiplier";
}

/** 12 rows; 8 hide the product and 4 hide the multiplier. */
export function buildBlankRows(): BlankRow[] {
  const hidden = new Set(shuffle(Array.from({ length: 12 }, (_, i) => i + 1)).slice(0, 4));
  return Array.from({ length: 12 }, (_, i) => ({
    b: i + 1,
    hide: hidden.has(i + 1) ? ("multiplier" as const) : ("product" as const),
  }));
}
