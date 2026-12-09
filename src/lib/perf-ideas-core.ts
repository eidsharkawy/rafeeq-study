/**
 * Pure core for the perf+ideas batch:
 *  - «وضع امتحان الغد»: tonight's focused plan from weakest points only.
 *  - «مقارنة شهر بشهر»: this month vs last month from the child's real data.
 *  - «أسئلة تحدي للأذكياء»: harder optional set after mastery.
 * No DB imports — the server layer feeds rows in, tests feed fixtures.
 */

/* ---------------- exam tomorrow ---------------- */

export interface WeakPoint {
  kind: "mistake" | "word" | "unit";
  /** Folder/subject label shown to the child. */
  subject: string;
  title: string;
  /** Higher = weaker / more urgent. */
  weakness: number;
  href: string;
}

export interface ExamTomorrowStep {
  title: string;
  detail: string;
  minutes: number;
  href: string;
  kind: WeakPoint["kind"] | "rest" | "mock";
}

/**
 * Build tonight's plan: only the weakest points, short blocks with a rest
 * in the middle, ending with a mini mock. Caps at ~60 minutes so the night
 * before an exam stays calm, and never invents work when there is no weak
 * evidence (then it is a light confidence review).
 */
export function buildExamTomorrowPlan(points: WeakPoint[], examSubject = ""): ExamTomorrowStep[] {
  const sorted = [...points]
    .filter((p) => p.weakness > 0)
    .sort((a, b) => b.weakness - a.weakness);
  // One step per subject first (variety beats drilling one subject all night).
  const picked: WeakPoint[] = [];
  const seenSubjects = new Set<string>();
  for (const p of sorted) {
    if (picked.length >= 4) break;
    if (seenSubjects.has(p.subject) && picked.length < 3) continue;
    seenSubjects.add(p.subject);
    picked.push(p);
  }
  for (const p of sorted) {
    if (picked.length >= 4) break;
    if (!picked.includes(p)) picked.push(p);
  }

  if (picked.length === 0) {
    return [
      {
        title: "مراجعة خفيفة بثقة",
        detail: examSubject
          ? `مفيش نقاط ضعف مسجلة في ${examSubject} — اقرأ الملخص وارتاح بدري`
          : "مفيش نقاط ضعف مسجلة — مراجعة خفيفة ونوم بدري",
        minutes: 15,
        href: "/exam-plan",
        kind: "mock",
      },
    ];
  }

  const steps: ExamTomorrowStep[] = [];
  picked.forEach((p, i) => {
    steps.push({
      title: p.title,
      detail: `${p.subject} — أضعف نقطة عندك، ركز عليها بس`,
      minutes: i === 0 ? 15 : 10,
      href: p.href,
      kind: p.kind,
    });
    if (i === 1 && picked.length > 2) {
      steps.push({ title: "استراحة ومية", detail: "قوم اتحرك 5 دقايق وارجع", minutes: 5, href: "/exam-tomorrow", kind: "rest" });
    }
  });
  steps.push({
    title: "امتحان مصغر أخير",
    detail: "أسئلة سريعة بالوقت عشان تدخل الامتحان واثق",
    minutes: 10,
    href: "/exam-simulator",
    kind: "mock",
  });
  return steps;
}

export function planTotalMinutes(steps: ExamTomorrowStep[]): number {
  return steps.reduce((s, x) => s + x.minutes, 0);
}

/* ---------------- month vs month ---------------- */

export interface MonthStats {
  xp: number;
  attempts: number;
  correct: number;
  sessions: number;
  activeDays: number;
}

export interface MonthCompareRow {
  key: keyof MonthStats | "accuracy";
  label: string;
  current: number;
  previous: number;
  /** Percent change, null when previous is 0 (no honest baseline). */
  changePct: number | null;
  suffix: string;
}

export function accuracyPct(s: MonthStats): number {
  return s.attempts > 0 ? Math.round((s.correct / s.attempts) * 100) : 0;
}

export function buildMonthCompare(current: MonthStats, previous: MonthStats): MonthCompareRow[] {
  const pct = (cur: number, prev: number): number | null =>
    prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;
  return [
    { key: "xp", label: "نقاط XP", current: current.xp, previous: previous.xp, changePct: pct(current.xp, previous.xp), suffix: "" },
    { key: "accuracy", label: "دقة الإجابات", current: accuracyPct(current), previous: accuracyPct(previous), changePct: pct(accuracyPct(current), accuracyPct(previous)), suffix: "%" },
    { key: "attempts", label: "محاولات تدريب", current: current.attempts, previous: previous.attempts, changePct: pct(current.attempts, previous.attempts), suffix: "" },
    { key: "sessions", label: "جلسات مذاكرة", current: current.sessions, previous: previous.sessions, changePct: pct(current.sessions, previous.sessions), suffix: "" },
    { key: "activeDays", label: "أيام نشاط", current: current.activeDays, previous: previous.activeDays, changePct: pct(current.activeDays, previous.activeDays), suffix: "" },
  ];
}

/** Month key helpers: "2026-12" -> previous "2026-11", day-range bounds. */
export function monthBounds(dayKey: string): { currentFrom: string; previousFrom: string; previousTo: string } {
  const [y, m] = dayKey.split("-").map(Number);
  const cur = `${y}-${String(m).padStart(2, "0")}-01`;
  const prevDate = new Date(Date.UTC(y, m - 2, 1));
  const prevFrom = prevDate.toISOString().slice(0, 10);
  return { currentFrom: cur, previousFrom: prevFrom, previousTo: cur };
}

/* ---------------- challenge-plus ---------------- */

export interface ChallengeCandidate {
  id: string;
  difficulty: number;
  /** Times the child already answered this correctly (mastery evidence). */
  correctBefore: number;
  folderName: string;
}

/**
 * Pick the optional harder set: highest difficulty first, preferring
 * questions the child has already mastered at normal level (so the stretch
 * is fair), and never repeating a question inside one set.
 */
export function pickChallengeQuestions<T extends ChallengeCandidate>(candidates: T[], limit = 8): T[] {
  const seen = new Set<string>();
  return [...candidates]
    .filter((c) => {
      if (seen.has(c.id)) return false;
      seen.add(c.id);
      return true;
    })
    .sort((a, b) => b.difficulty - a.difficulty || b.correctBefore - a.correctBefore)
    .slice(0, limit);
}

/** Challenge is unlocked once the child has some mastered material. */
export function challengeUnlocked(masteredWords: number, correctAttempts: number): boolean {
  return masteredWords >= 10 || correctAttempts >= 30;
}
