/**
 * Pure logic for the next ten Rafiq features (Saturday mistake test, Arabic
 * reading aloud, daily life-math, bedtime voice flashcards, monthly family
 * goal, student mastery map, board-photo questions, smart schedule reminder,
 * one-minute word sprint, weekly voice summary for the child).
 * No app imports: everything here is unit-tested directly.
 */

// ------------------------------------------------------------------ dates
/** Weekday (0=Sunday … 6=Saturday) of a YYYY-MM-DD day key, timezone-safe. */
export function weekdayOfDay(day: string): number {
  return new Date(`${day}T12:00:00+03:00`).getUTCDay();
}
export function addDaysKey(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00+03:00`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** The Saturday that starts the study week containing `day` (Sat–Thu, Fri rest). */
export function saturdayWeekKey(day: string): string {
  const wd = weekdayOfDay(day); // Sat=6
  const back = wd === 6 ? 0 : wd + 1; // Sun→1 … Fri→6
  return addDaysKey(day, -back);
}
export function isSaturday(day: string): boolean {
  return weekdayOfDay(day) === 6;
}
export function monthKeyOf(day: string): string {
  return day.slice(0, 7);
}

// ------------------------------------------------- 1 Saturday mistake test
export interface SaturdayItemResult {
  subject_name: string;
  correct: boolean;
}
export interface SaturdaySummary {
  total: number;
  correct: number;
  improved: string[]; // subjects answered fully right in the test
  stillWrong: string[]; // subjects with at least one wrong answer
  message: string;
}
export function saturdaySummary(results: SaturdayItemResult[]): SaturdaySummary {
  const bySubject = new Map<string, { right: number; wrong: number }>();
  for (const r of results) {
    const s = bySubject.get(r.subject_name) || { right: 0, wrong: 0 };
    if (r.correct) s.right++;
    else s.wrong++;
    bySubject.set(r.subject_name, s);
  }
  const improved = [...bySubject.entries()].filter(([, s]) => s.wrong === 0 && s.right > 0).map(([n]) => n);
  const stillWrong = [...bySubject.entries()].filter(([, s]) => s.wrong > 0).map(([n]) => n);
  const correct = results.filter((r) => r.correct).length;
  const message = !results.length
    ? "لسه مفيش نتيجة لاختبار السبت."
    : stillWrong.length === 0
      ? `اتحسّن في كل اللي غلط فيه الأسبوع ده (${correct}/${results.length}) 🎉`
      : `اتحسّن في: ${improved.join("، ") || "—"} • لسه بيغلط في: ${stillWrong.join("، ")} (${correct}/${results.length})`;
  return { total: results.length, correct, improved, stillWrong, message };
}

// ------------------------------------------------------ 2 Arabic reading
const TASHKEEL = /[ً-ٰٟ]/g;
export function stripTashkeel(s: string): string {
  return String(s || "").replace(TASHKEEL, "");
}
/** Normalize Arabic for speech comparison (hamza/ة/ى variants folded). */
export function normalizeArabicSpeech(s: string): string {
  return stripTashkeel(s)
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\u0621-\u064A0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function lev(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
const ARABIC_TIPS: Array<[RegExp, string]> = [
  [/ة/, "التاء المربوطة (ة) بتتنطق «ه» خفيفة وانت واقف عليها، و«ت» وانت موصّل الكلام."],
  [/ى/, "الألف المقصورة (ى) آخر الكلمة بتتنطق ألف ممدودة."],
  [/ّ/, "الشدة: الحرف المشدد بيتنطق مرتين — مرة ساكن ومرة متحرك."],
  [/[إأآ]/, "الهمزة على الألف بتتنطق واضحة من أول الحلق."],
  [/[ًٌٍ]/, "التنوين آخر الكلمة بيتنطق «ن» خفيفة."],
  [/ال/, "«ال» التعريف: لو بعدها حرف شمسي (ت، د، ر، س، ش، ص، ن…) اللام مش بتتنطق."],
];
export interface ArabicReadingResult {
  score: number;
  heard: string;
  words: Array<{ target: string; heard: string; ok: boolean }>;
  tips: string[];
  verdict: string;
  /** Honest limit: speech recognition returns letters, not diacritics. */
  tashkeelNote: string;
}
export function scoreArabicReading(target: string, heardRaw: string): ArabicReadingResult {
  const targetWords = String(target || "").split(/\s+/).filter(Boolean);
  const heardWords = String(heardRaw || "").split(/\s+/).filter(Boolean);
  const words = targetWords.map((tw, i) => {
    const hw = heardWords[i] || "";
    const nt = normalizeArabicSpeech(tw);
    const nh = normalizeArabicSpeech(hw);
    const ok = Boolean(nt) && (nt === nh || (nt.length > 3 && lev(nt, nh) <= 1));
    return { target: tw, heard: hw, ok };
  });
  const score = words.length ? Math.round((words.filter((w) => w.ok).length / words.length) * 100) : 0;
  const tips: string[] = [];
  for (const w of words.filter((x) => !x.ok)) {
    for (const [re, tip] of ARABIC_TIPS) if (re.test(w.target) && !tips.includes(tip)) tips.push(tip);
    if (tips.length >= 3) break;
  }
  if (!tips.length && score < 100) tips.push("اسمع الفقرة من زرار السماعة واقرأها ببطء كلمة كلمة.");
  return {
    score,
    heard: heardWords.join(" "),
    words,
    tips: tips.slice(0, 3),
    verdict: score >= 90 ? "قراءة ممتازة! 🌟" : score >= 60 ? "قريب جداً، جرّب مرة كمان 💪" : "اسمعها الأول وبعدين اقرأها ببطء 🎧",
    tashkeelNote:
      "التقييم على نطق الكلمات والحروف؛ التعرف الصوتي مش بيرجّع التشكيل، فالتشكيل اللي شايفه على الفقرة هو مرجعك وانت بتقرأ — ركّز على الحركات القصيرة (فتحة/ضمة/كسرة) وانت بتنطق.",
  };
}
/** Vocalized fallback passages (used only when the child's lessons have no Arabic text yet). */
export const ARABIC_READING_FALLBACK: Array<{ title: string; text: string }> = [
  { title: "فقرة تدريبية: المدرسة", text: "ذَهَبَ الطَّالِبُ إِلَى الْمَدْرَسَةِ فِي الصَّبَاحِ، وَحَمَلَ حَقِيبَتَهُ وَكُتُبَهُ." },
  { title: "فقرة تدريبية: القراءة", text: "الْقِرَاءَةُ تُنِيرُ الْعَقْلَ وَتَفْتَحُ أَبْوَابَ الْمَعْرِفَةِ لِلْإِنْسَانِ." },
  { title: "فقرة تدريبية: النظافة", text: "يُحَافِظُ التِّلْمِيذُ الْمُجْتَهِدُ عَلَى نَظَافَةِ فَصْلِهِ وَمَدْرَسَتِهِ." },
];

// ------------------------------------------------------- 3 daily life math
export type MathLevel = "young" | "primary" | "prep";
export function mathLevelForGrade(grade: string): MathLevel {
  const g = String(grade || "");
  if (/إعدادي|متوسط|ثانوي/.test(g)) return "prep";
  if (/الرابع|الخامس|السادس|4|5|6/.test(g)) return "primary";
  return "young";
}
function seedRand(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h ^= h >>> 13;
    return ((h >>> 0) % 100000) / 100000;
  };
}
export interface DailyMathProblem {
  kind: "shopping" | "time" | "distance";
  kindLabel: string;
  text: string;
  hint: string;
  unit: string;
  answer: number;
  explanation: string;
}
/**
 * One deterministic life problem per child per day (same seed → same problem,
 * so the server can re-derive the answer without storing it). Friday is rest:
 * callers must not serve it on Friday.
 */
export function dailyMathProblem(seed: string, level: MathLevel): DailyMathProblem {
  const rand = seedRand(seed);
  const pick = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  const kind = (["shopping", "time", "distance"] as const)[Math.floor(rand() * 3)];
  if (kind === "shopping") {
    if (level === "young") {
      const a = pick(2, 9), b = pick(2, 9);
      return { kind, kindLabel: "مشتريات", unit: "ريال", answer: a + b,
        text: `اشتريت قلم بـ ${a} ريال وكراسة بـ ${b} ريال. هتدفع كام على بعض؟`,
        hint: "اجمع تمن الحاجتين.", explanation: `${a} + ${b} = ${a + b} ريال.` };
    }
    if (level === "primary") {
      const n = pick(3, 9), price = pick(4, 15), paid = n * price + pick(5, 40);
      return { kind, kindLabel: "مشتريات", unit: "ريال", answer: paid - n * price,
        text: `اشتريت ${n} علب عصير، العلبة بـ ${price} ريال، ودفعت ${paid} ريال. الباقي كام؟`,
        hint: "احسب تمن العلب كلها الأول، وبعدين اطرح من اللي دفعته.",
        explanation: `التمن ${n} × ${price} = ${n * price}، والباقي ${paid} − ${n * price} = ${paid - n * price} ريال.` };
    }
    const price = pick(40, 200), pct = [10, 15, 20, 25][pick(0, 3)];
    const answer = Math.round(price * (1 - pct / 100) * 100) / 100;
    return { kind, kindLabel: "مشتريات", unit: "ريال", answer,
      text: `لعبة تمنها ${price} ريال وعليها خصم ${pct}%. هتدفع كام بعد الخصم؟`,
      hint: "احسب قيمة الخصم الأول (النسبة من التمن) وبعدين اطرحها.",
      explanation: `الخصم ${pct}% من ${price} = ${(price * pct) / 100}، فتدفع ${price} − ${(price * pct) / 100} = ${answer} ريال.` };
  }
  if (kind === "time") {
    if (level === "young") {
      const start = pick(3, 6), dur = pick(1, 3);
      return { kind, kindLabel: "وقت", unit: "الساعة", answer: start + dur,
        text: `بدأت تلعب الساعة ${start} ولعبت ${dur} ${dur === 1 ? "ساعة" : "ساعات"}. خلصت الساعة كام؟`,
        hint: "زوّد ساعات اللعب على ساعة البداية.", explanation: `${start} + ${dur} = ${start + dur}.` };
    }
    if (level === "primary") {
      const startH = pick(4, 6), startM = [0, 15, 30, 45][pick(0, 3)], dur = [30, 45, 60, 75, 90][pick(0, 4)];
      const endMin = startH * 60 + startM + dur;
      const answer = Math.floor(endMin / 60) * 100 + (endMin % 60); // HHMM as a number, e.g. 545 = 5:45
      return { kind, kindLabel: "وقت", unit: "اكتبها زي 545 يعني 5:45", answer,
        text: `المذاكرة بدأت الساعة ${startH}:${String(startM).padStart(2, "0")} وقعدت ${dur} دقيقة. خلصت الساعة كام؟ (اكتبها أرقام بس، زي 545 يعني 5:45)`,
        hint: "زوّد الدقايق، وكل 60 دقيقة تبقى ساعة.",
        explanation: `${startH}:${String(startM).padStart(2, "0")} + ${dur} دقيقة = ${Math.floor(endMin / 60)}:${String(endMin % 60).padStart(2, "0")}.` };
    }
    const km = pick(60, 240), speed = [40, 60, 80][pick(0, 2)];
    const hours = Math.round((km / speed) * 100) / 100;
    return { kind, kindLabel: "وقت", unit: "ساعة", answer: hours,
      text: `عربية ماشية بسرعة ${speed} كم/ساعة وعايزة تقطع ${km} كم. هتاخد كام ساعة؟`,
      hint: "الزمن = المسافة ÷ السرعة.", explanation: `${km} ÷ ${speed} = ${hours} ساعة.` };
  }
  // distance
  if (level === "young") {
    const a = pick(3, 12), b = pick(2, 9);
    return { kind, kindLabel: "مسافة", unit: "متر", answer: a + b,
      text: `مشيت ${a} متر لحد البقالة، وبعدين ${b} متر كمان لحد الملعب. مشيت كام متر على بعض؟`,
      hint: "اجمع المسافتين.", explanation: `${a} + ${b} = ${a + b} متر.` };
  }
  if (level === "primary") {
    const laps = pick(3, 8), lap = pick(100, 400);
    return { kind, kindLabel: "مسافة", unit: "متر", answer: laps * lap,
      text: `لفة الملعب ${lap} متر، وجريت ${laps} لفات. جريت كام متر على بعض؟`,
      hint: "اضرب طول اللفة في عدد اللفات.", explanation: `${laps} × ${lap} = ${laps * lap} متر.` };
  }
  const a = pick(12, 90), b = pick(8, 60);
  return { kind, kindLabel: "مسافة", unit: "كم", answer: Math.round(Math.hypot(a, b) * 100) / 100,
    text: `مدينة ب على بعد ${a} كم شمال مدينة أ، ومدينة ج على بعد ${b} كم شرق مدينة ب. المسافة المستقيمة بين أ و ج كام كم تقريباً؟ (قرّب لرقمين عشريين)`,
    hint: "دي مثلث قائم الزاوية: المسافة = جذر (الأول² + التاني²).",
    explanation: `√(${a}² + ${b}²) = √(${a * a + b * b}) ≈ ${Math.round(Math.hypot(a, b) * 100) / 100} كم.` };
}
export function dailyMathCorrect(problem: DailyMathProblem, given: number): boolean {
  return Number.isFinite(given) && Math.abs(given - problem.answer) < 0.011;
}

// --------------------------------------------- 4 bedtime voice flashcards
export interface FlashcardWord { word_id: string; word: string; meaning_ar: string; emoji: string }
/** Weak words first, deduped, capped — the «ردد ورايا» bedtime set. */
export function pickBedtimeFlashcards(words: FlashcardWord[], cap = 8): FlashcardWord[] {
  const seen = new Set<string>();
  const out: FlashcardWord[] = [];
  for (const w of words) {
    if (!w.word_id || seen.has(w.word_id) || !w.word.trim()) continue;
    seen.add(w.word_id);
    out.push(w);
    if (out.length >= cap) break;
  }
  return out;
}

// ------------------------------------------------ 5 monthly family goal
export function validateMonthlyGoal(target: unknown, reward: unknown): { ok: true; target: number; reward: string } | { ok: false; error: string } {
  const t = Math.round(Number(target));
  if (!Number.isFinite(t) || t < 10 || t > 100000) return { ok: false, error: "الهدف لازم يكون من 10 لـ 100000 سؤال" };
  const r = String(reward || "").trim().slice(0, 120);
  if (r.length < 2) return { ok: false, error: "اكتب الجائزة العائلية" };
  return { ok: true, target: t, reward: r };
}
export function monthlyGoalProgress(answered: number, target: number) {
  const pct = target > 0 ? Math.min(100, Math.round((answered / target) * 100)) : 0;
  return { answered, target, pct, remaining: Math.max(0, target - answered), done: target > 0 && answered >= target };
}

// ------------------------------------------------------ 6 mastery map
export type MasteryBand = "strong" | "growing" | "weak" | "new";
export function masteryBand(pct: number, attempted: number): MasteryBand {
  if (attempted <= 0) return "new";
  if (pct >= 80) return "strong";
  if (pct >= 50) return "growing";
  return "weak";
}
export const MASTERY_BAND_META: Record<MasteryBand, { label: string; cls: string; bar: string }> = {
  strong: { label: "قوي", cls: "bg-[#146B5E]/12 text-[#146B5E]", bar: "bg-[#146B5E]" },
  growing: { label: "بيتحسن", cls: "bg-[#E6A817]/20 text-[#8B6207]", bar: "bg-[#E6A817]" },
  weak: { label: "محتاج شغل", cls: "bg-[#C44A20]/12 text-[#C44A20]", bar: "bg-[#C44A20]" },
  new: { label: "لسه ما بدأش", cls: "bg-[#F2EADB] text-[#5C6370]", bar: "bg-[#D8CBB2]" },
};
export interface SubjectMastery {
  subject_id: string; subject_name: string; subject_type: string;
  total: number; attempted: number; mastered: number; pct: number; band: MasteryBand;
}
/** Weakest attempted subject first — what the student should pick next. */
export function weakestSubject(subjects: SubjectMastery[]): SubjectMastery | null {
  const attempted = subjects.filter((s) => s.attempted > 0);
  if (!attempted.length) return subjects[0] || null;
  return [...attempted].sort((a, b) => a.pct - b.pct || b.attempted - a.attempted)[0];
}

// ------------------------------------------- 8 smart schedule reminder
export interface ReminderPlan {
  /** "HH:MM" study window start the reminder points at, or null. */
  windowStart: string | null;
  /** "HH:MM" when the reminder should fire (window start − lead). */
  remindAt: string | null;
  dueNow: boolean;
  reason: string;
}
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/**
 * Next smart reminder from today's suggested study windows (not a fixed
 * clock time): fire `leadMin` before the first window that has not started
 * yet. Friday never reminds. `dueNow` is true inside [remindAt, windowStart)
 * so a cron ticking every few minutes sends exactly once (the server also
 * logs per child/day/window to dedupe).
 */
export function smartReminderPlan(
  windows: Array<{ start: string; end: string }>,
  nowMinutes: number,
  weekday: number,
  leadMin = 15
): ReminderPlan {
  if (weekday === 5) return { windowStart: null, remindAt: null, dueNow: false, reason: "الجمعة إجازة — مفيش تذكير" };
  const sorted = [...windows].sort((a, b) => toMin(a.start) - toMin(b.start));
  for (const w of sorted) {
    const start = toMin(w.start);
    const remind = Math.max(0, start - leadMin);
    if (nowMinutes < start) {
      return {
        windowStart: w.start, remindAt: toTime(remind), dueNow: nowMinutes >= remind,
        reason: `تذكير قبل وقت مذاكرتك المقترح (${w.start}) بـ ${leadMin} دقيقة`,
      };
    }
  }
  return { windowStart: null, remindAt: null, dueNow: false, reason: sorted.length ? "وقت مذاكرة النهارده عدّى" : "لسه مفيش جدول — ضيف مواعيدك في «جدولي» عشان التذكير يبقى على وقتك" };
}

// ------------------------------------------------- 9 one-minute word sprint
export const WORD_SPRINT_SECONDS = 60;
export interface SprintAnswer { word_id: string; meaning_ar: string }
export function scoreWordSprint(deck: Array<{ word_id: string; meaning_ar: string }>, answers: SprintAnswer[]) {
  const byId = new Map(deck.map((d) => [d.word_id, d.meaning_ar.trim()]));
  const seen = new Set<string>();
  let correct = 0, answered = 0;
  for (const a of answers.slice(0, deck.length * 3)) {
    if (!byId.has(a.word_id) || seen.has(a.word_id)) continue;
    seen.add(a.word_id);
    answered++;
    if (String(a.meaning_ar || "").trim() === byId.get(a.word_id)) correct++;
  }
  return { correct, answered };
}

// ------------------------------------------ 10 weekly voice summary (child)
export interface WeeklyChildStats {
  childName: string;
  answered: number;
  correct: number;
  activeDays: number;
  bestSubject: { name: string; correct: number; answered: number } | null;
  weakestSubject: { name: string; pct: number } | null;
  masteredMistakes: number;
  dailyGoal: number;
}
/** Rafiq's spoken weekly summary — built ONLY from the child's real numbers. */
export function weeklyChildSummaryText(s: WeeklyChildStats): { best: string; goal: string; spoken: string } {
  if (s.answered <= 0) {
    const best = "الأسبوع ده لسه ما حلّيتش أسئلة، فمفيش إنجاز أقولهولك بصراحة.";
    const goal = `هدف الأسبوع الجاي: ابدأ بـ ${Math.max(5, s.dailyGoal)} أسئلة في اليوم، وأنا معاك خطوة خطوة.`;
    return { best, goal, spoken: `أهلاً يا ${s.childName}. ${best} ${goal}` };
  }
  const accuracy = Math.round((s.correct / s.answered) * 100);
  const bestParts = [`حلّيت ${s.answered} سؤال الأسبوع ده وصح منهم ${s.correct} (${accuracy}%) في ${s.activeDays} ${s.activeDays === 1 ? "يوم" : "أيام"}.`];
  if (s.bestSubject && s.bestSubject.answered > 0)
    bestParts.push(`أحسن مادة عندك كانت ${s.bestSubject.name}: ${s.bestSubject.correct} صح من ${s.bestSubject.answered}.`);
  if (s.masteredMistakes > 0)
    bestParts.push(`وخلّصت ${s.masteredMistakes} ${s.masteredMistakes === 1 ? "غلطة" : "غلطات"} من دفتر أخطائك وبقيت متقنها.`);
  const best = bestParts.join(" ");
  const goal = s.weakestSubject
    ? `هدف الأسبوع الجاي: نشتغل على ${s.weakestSubject.name} لأن إتقانك فيها ${s.weakestSubject.pct}%، ونكمّل هدفك اليومي ${s.dailyGoal} سؤال.`
    : `هدف الأسبوع الجاي: نكمّل هدفك اليومي ${s.dailyGoal} سؤال ونحافظ على نفس المستوى.`;
  return { best, goal, spoken: `أهلاً يا ${s.childName}! ${best} ${goal} أنا فخور بيك، ويلا نكمّل.` };
}
