/**
 * «مذاكرتي» home layout logic (pure, unit-tested):
 * three sub-tabs (النهارده / موادي / تقدمي), one prioritised task list for
 * today, and the single «ابدأ / كمّل» primary action.
 *
 * Priority for the big start button, exactly as approved:
 *   1. an overdue parent quiz
 *   2. today's study plan
 *   3. finals revision (or the midyear-break set in its season)
 *   4. today's due review
 * Anything else pending (a not-yet-due quiz, words of the day, the daily
 * challenge) is only a fallback when none of the four above is waiting.
 */

export type HomeTab = "today" | "subjects" | "progress";

export const HOME_TABS: Array<{ id: HomeTab; label: string }> = [
  { id: "today", label: "النهارده" },
  { id: "subjects", label: "موادي" },
  { id: "progress", label: "تقدمي" },
];

/** Tab from a ?tab= value / hash; anything unknown lands on «النهارده». */
export function parseHomeTab(raw: string | null | undefined): HomeTab {
  const v = String(raw || "").trim().toLowerCase().replace(/^#/, "");
  if (v === "subjects" || v === "progress" || v === "today") return v;
  return "today";
}

export type HomeTaskKind =
  | "parent-quiz"
  | "plan"
  | "season"
  | "daily-review"
  | "words"
  | "challenge"
  | "exam";

export interface HomeTask {
  id: string;
  kind: HomeTaskKind;
  title: string;
  subtitle: string;
  /** e.g. «٥ أسئلة» — shown as a small count pill when present. */
  countLabel: string | null;
  href: string;
  done: boolean;
  overdue: boolean;
  started: boolean;
  actionLabel: string;
}

export interface QuizTaskInput {
  assignment_id: string;
  title: string;
  subject_name: string;
  total: number;
  status: string;
  overdue: boolean;
  dueLabel: string | null;
}

export interface PlanTaskInput {
  id: string;
  lessonName: string;
  subjectName: string;
  overdue: boolean;
  done: boolean;
  href: string;
  actionLabel: string;
}

export interface FinalsTaskInput {
  subjectName: string;
  count: number;
  done: boolean;
  focusLabel: string | null;
}

export type MidyearState = "disabled" | "upcoming" | "scheduled" | "rest" | "friday" | "ended";

export interface MidyearTaskInput {
  state: MidyearState;
  count: number;
  done: boolean;
  /** Ready-made Arabic explanation from the card logic (upcoming/rest/friday). */
  message: string;
}

export interface ReviewTaskInput {
  count: number;
  minutes: number;
  finishedToday: boolean;
  reviewedToday: number;
}

export interface WordsTaskInput {
  total: number;
  learned: number;
  isFriday: boolean;
  unitName: string | null;
}

export interface ChallengeTaskInput {
  /** Challenges this child can play today. */
  eligible: number;
  doneCount: number;
  startedCount: number;
  isFriday: boolean;
}

export interface TodayTasksInput {
  quizzes: QuizTaskInput[];
  /** True when the child has parent quizzes but all of them are finished. */
  quizzesAllDone: boolean;
  planItems: PlanTaskInput[];
  /** Plan exists but has no lessons today (rest day / empty plan). */
  planEmptyLabel: string | null;
  finals: FinalsTaskInput | null;
  midyear: MidyearTaskInput | null;
  review: ReviewTaskInput | null;
  words: WordsTaskInput | null;
  challenge: ChallengeTaskInput | null;
}

/**
 * Finals revision and the midyear-break plan are seasonal alternatives:
 * exactly one of them shows in today's list. A pending set always wins;
 * otherwise a finished finals set shows as done, and the break plan's
 * upcoming/rest/friday note shows when there is no finals set at all.
 */
export function pickSeasonTask(
  finals: FinalsTaskInput | null,
  midyear: MidyearTaskInput | null
): HomeTask | null {
  const midyearVisible =
    midyear && midyear.state !== "disabled" && midyear.state !== "ended" ? midyear : null;
  const midyearPending =
    midyearVisible && midyearVisible.state === "scheduled" && !midyearVisible.done
      ? midyearVisible
      : null;

  if (finals && !finals.done) return finalsTask(finals);
  if (midyearPending) return midyearTask(midyearPending);
  if (finals) return finalsTask(finals);
  if (midyearVisible) return midyearTask(midyearVisible);
  return null;
}

function finalsTask(f: FinalsTaskInput): HomeTask {
  return {
    id: "season-finals",
    kind: "season",
    title: `مراجعة الامتحانات — ${f.subjectName}`,
    subtitle: f.done
      ? "خلصت مجموعة النهارده"
      : f.focusLabel
        ? `أسئلة قصيرة • ${f.focusLabel}`
        : "أسئلة قصيرة من أهم الحاجات",
    countLabel: `${f.count} سؤال`,
    href: "/finals-revision",
    done: f.done,
    overdue: false,
    started: false,
    actionLabel: "ابدأ",
  };
}

function midyearTask(m: MidyearTaskInput): HomeTask {
  const scheduled = m.state === "scheduled";
  return {
    id: "season-midyear",
    kind: "season",
    title: "خطة إجازة نصف السنة",
    subtitle: m.message,
    countLabel: scheduled && m.count > 0 ? `${m.count} سؤال` : null,
    href: "/midyear-break",
    // Upcoming/rest/friday notes are information, not a task to start:
    // they sit with the folded/done group instead of the pending list.
    done: !scheduled || m.done,
    overdue: false,
    started: false,
    actionLabel: "ابدأ على مهلك",
  };
}

/**
 * Today's single prioritised list. Pending first, in this order:
 * parent quizzes (overdue first), today's plan lessons, the seasonal set
 * (finals OR midyear), today's review, words of the day, the daily
 * challenge, and the mock-exam shortcut. Finished items keep their order
 * in the separate `done` group so the UI can fold them away with a ✓.
 */
export function buildTodayTasks(input: TodayTasksInput): { pending: HomeTask[]; done: HomeTask[] } {
  const all: HomeTask[] = [];

  const quizzes = [...input.quizzes].sort((a, b) => Number(b.overdue) - Number(a.overdue));
  for (const q of quizzes) {
    all.push({
      id: `quiz-${q.assignment_id}`,
      kind: "parent-quiz",
      title: q.title,
      subtitle: [q.subject_name, q.dueLabel].filter(Boolean).join(" • "),
      countLabel: `${q.total} سؤال`,
      href: `/quizzes/${q.assignment_id}`,
      done: false,
      overdue: q.overdue,
      started: q.status === "started",
      actionLabel: q.status === "started" ? "كمّل" : "ابدأ",
    });
  }
  if (input.quizzesAllDone) {
    all.push({
      id: "quizzes-all-done",
      kind: "parent-quiz",
      title: "اختبارات من ولي الأمر",
      subtitle: "خلّصت كل اختباراتك",
      countLabel: null,
      href: "/quizzes",
      done: true,
      overdue: false,
      started: false,
      actionLabel: "شوفها",
    });
  }

  for (const it of input.planItems) {
    all.push({
      id: `plan-${it.id}`,
      kind: "plan",
      title: it.lessonName,
      subtitle: it.overdue ? `${it.subjectName} • متأخر من خطة قبل كده` : `خطة النهارده • ${it.subjectName}`,
      countLabel: null,
      href: it.href,
      done: it.done,
      overdue: it.overdue && !it.done,
      started: false,
      actionLabel: it.actionLabel,
    });
  }
  if (input.planItems.length === 0 && input.planEmptyLabel) {
    all.push({
      id: "plan-empty",
      kind: "plan",
      title: "خطة النهارده",
      subtitle: input.planEmptyLabel,
      countLabel: null,
      href: "/",
      done: true,
      overdue: false,
      started: false,
      actionLabel: "شوفها",
    });
  }

  const season = pickSeasonTask(input.finals, input.midyear);
  if (season) all.push(season);

  if (input.review) {
    const r = input.review;
    all.push({
      id: "daily-review",
      kind: "daily-review",
      title: "مراجعة اليوم",
      subtitle:
        r.count > 0
          ? `حوالي ${r.minutes} دقايق${r.reviewedToday > 0 ? ` • راجعت ${r.reviewedToday} النهارده` : ""}`
          : r.finishedToday
            ? "خلصت مراجعة النهارده"
            : "مفيش حاجة مستنية مراجعة دلوقتي",
      countLabel: r.count > 0 ? `${r.count} حاجة` : null,
      href: "/daily-review",
      done: r.count === 0,
      overdue: false,
      started: r.reviewedToday > 0 && r.count > 0,
      actionLabel: r.finishedToday && r.count > 0 ? "راجع تاني" : "ابدأ المراجعة",
    });
  }

  if (input.words && (input.words.isFriday || input.words.total > 0)) {
    const w = input.words;
    const allLearned = w.total > 0 && w.learned >= w.total;
    all.push({
      id: "words-of-the-day",
      kind: "words",
      title: "كلمات اليوم",
      subtitle: w.isFriday
        ? "النهارده الجمعة إجازة — مفيش كلمات جديدة"
        : `${w.unitName ? `${w.unitName} • ` : ""}اتعلمت ${w.learned} من ${w.total}`,
      countLabel: w.isFriday ? null : `${w.total} كلمات`,
      href: "#words-of-the-day",
      done: w.isFriday || allLearned,
      overdue: false,
      started: w.learned > 0 && !allLearned,
      actionLabel: "اتعلمها",
    });
  }

  if (input.challenge && !input.challenge.isFriday && input.challenge.eligible > 0) {
    const c = input.challenge;
    const allDone = c.doneCount >= c.eligible;
    all.push({
      id: "daily-challenge",
      kind: "challenge",
      title: "تحدي اليوم",
      subtitle: allDone
        ? "خلصت تحدي النهارده"
        : "تحدي جديد النهارده — نافس إخواتك واكسب أوسمة",
      countLabel: c.eligible > 1 ? `${c.eligible} تحديات` : null,
      href: "/challenges",
      done: allDone,
      overdue: false,
      started: c.startedCount > 0 && !allDone,
      actionLabel: c.startedCount > 0 ? "كمّل التحدي" : "ابدأ التحدي",
    });
  }

  // Mock exam shortcut (was a tile under «مراجعة اليوم»): always available,
  // never the primary action, never counted as done.
  all.push({
    id: "mock-exam",
    kind: "exam",
    title: "امتحان تجريبي",
    subtitle: "اختار المادة والوحدات وامتحن نفسك بالوقت",
    countLabel: null,
    href: "/exam",
    done: false,
    overdue: false,
    started: false,
    actionLabel: "جرّب",
  });

  return {
    pending: all.filter((t) => !t.done),
    done: all.filter((t) => t.done),
  };
}

/** The one task behind the big «ابدأ / كمّل» button (null = all clear). */
export function pickPrimaryTask(pending: HomeTask[]): HomeTask | null {
  const first = (pred: (t: HomeTask) => boolean) => pending.find(pred) || null;
  return (
    first((t) => t.kind === "parent-quiz" && t.overdue) ||
    first((t) => t.kind === "plan") ||
    first((t) => t.kind === "season") ||
    first((t) => t.kind === "daily-review") ||
    first((t) => t.kind === "parent-quiz") ||
    first((t) => t.kind === "words") ||
    first((t) => t.kind === "challenge") ||
    null
  );
}

export interface QuickChip {
  id: "review" | "challenge" | "weak-words";
  label: string;
  href: string;
}

/** Quick chips under the big button — only the ones that have content. */
export function buildQuickChips(input: {
  reviewCount: number;
  challenge: ChallengeTaskInput | null;
  weakWordsCount: number;
}): QuickChip[] {
  const chips: QuickChip[] = [];
  if (input.reviewCount > 0) {
    chips.push({ id: "review", label: `مراجعة مستحقة ${input.reviewCount}`, href: "/daily-review" });
  }
  const c = input.challenge;
  if (c && !c.isFriday && c.eligible > 0 && c.doneCount < c.eligible) {
    chips.push({ id: "challenge", label: "تحدي اليوم", href: "/challenges" });
  }
  if (input.weakWordsCount > 0) {
    chips.push({ id: "weak-words", label: `كلمات صعبة ${input.weakWordsCount}`, href: "/weak-words" });
  }
  return chips;
}

/**
 * Primary-age (kids mode) sees at most 5 pending tasks up front; the rest
 * fold behind «باقي مهام النهارده». Standard mode shows the whole list.
 */
/**
 * Density-aware folding: «الوضع البسيط» (kidsMode) shows the first 3
 * tasks and folds the rest; the full density shows 6 before folding.
 * Nothing is hidden permanently — folded tasks are one tap away.
 */
export function splitVisibleTasks<T>(pending: T[], kidsMode: boolean): { visible: T[]; folded: T[] } {
  const limit = kidsMode ? 3 : 6;
  if (pending.length <= limit) return { visible: pending, folded: [] };
  return { visible: pending.slice(0, limit), folded: pending.slice(limit) };
}
