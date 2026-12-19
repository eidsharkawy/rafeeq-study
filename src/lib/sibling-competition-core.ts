import { dayKey } from "./dates";
import { parseGrade } from "./grades";
import { listeningCompetitionBonus } from "./summary-audio-listen-core";

/**
 * Weekly sibling competition (مسابقة بين الإخوات) — pure scoring core.
 *
 * Fairness model: each child is scored against their OWN age/level target,
 * never against the sibling's raw volume, so the younger child can genuinely
 * win with fewer raw answers.
 *
 *   daily target (answered items): the child's own configured daily
 *   questions goal (children.daily_goal_questions, default 20), so a
 *   parent can tune it per child; the grade table below is only the
 *   fallback when no goal is stored.
 *   daily points (0..100) = min(100, 100 × min(1, answered / target)
 *                           × accuracy + listening bonus)
 *   (accuracy carries full weight: zero correct answers = zero solving
 *   points, there is no guaranteed floor for showing up. Listening to a
 *   lesson summary adds a SEPARATE bonus of min(10, listeningXp / 2) —
 *   never counted as answered/correct, so accuracy is untouched and
 *   listening alone tops out at 10/100: it cannot beat solving.)
 *   weekly score (0..100) = mean of the finished scoring days so far,
 *                           plus today ONLY once the child has real
 *                           activity today (an unfinished today with no
 *                           activity yet never enters the denominator as
 *                           a zero and drags the score down in the
 *                           morning; finished days with no activity stay
 *                           zero; all 6 once Thursday ends. Sole
 *                           exception: on Saturday itself the one elapsed
 *                           day stays in the denominator with its 0
 *                           points — the score is 0 either way, and the
 *                           denominator must never reach 0)
 *
 * The daily cap is the target itself: answering beyond it adds nothing
 * (only better accuracy still helps), so grinding cannot buy the week.
 * A missed day scores 0 for that day only — no negative penalty, and the
 * child can still win the remaining days. Friday is completely excluded:
 * activity recorded on Friday never counts, and Friday itself is the
 * results/rest day before the next Saturday week.
 *
 * Activity is real recorded work only (practice sessions incl. mock exams
 * and daily review, completed daily challenges, times-tables tests,
 * finished homework, word sprint, KG activities and 3D-game answers) —
 * answered items only, no invented points and no raw-XP comparison.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
/** Saturday..Thursday. Friday (index 6 of the week) never scores. */
export const COMPETITION_DAYS = 6;

/** The named pair for this family; falls back to the first two siblings. */
export const PREFERRED_PAIR = ["ch-4b858222", "child-default"] as const;

export function dailyTargetForGrade(gradeLevel: string | null | undefined): number {
  const stage = parseGrade(gradeLevel).option?.stage;
  switch (stage) {
    case "kg":
      return 15;
    case "primary":
      return 25;
    case "prep":
      return 40;
    case "secondary":
    case "university":
      return 50;
    default:
      return 30;
  }
}

/**
 * Competition target for one child: their configured daily questions goal
 * (clamped to the same 5..200 range as the daily-goal editor), falling
 * back to the grade table only when no goal is stored.
 */
export function competitionTargetForChild(
  gradeLevel: string | null | undefined,
  dailyGoalQuestions: number | null | undefined
): number {
  const goal = Number(dailyGoalQuestions);
  if (Number.isFinite(goal) && goal > 0) return Math.min(200, Math.max(5, Math.round(goal)));
  return dailyTargetForGrade(gradeLevel);
}

function dowOf(day: string): number {
  // Noon Riyadh keeps the UTC weekday equal to the Riyadh weekday.
  return new Date(`${day}T12:00:00+03:00`).getUTCDay(); // 0 Sun … 5 Fri … 6 Sat
}

export function addDays(day: string, n: number): string {
  return dayKey(new Date(`${day}T12:00:00+03:00`).getTime() + n * DAY_MS);
}

/** Saturday that starts the competition week containing `ms` (Riyadh). */
export function competitionWeekKey(ms = Date.now()): string {
  const today = dayKey(ms);
  const back = (dowOf(today) + 1) % 7; // days since Saturday (Friday -> 6)
  return addDays(today, -back);
}

/** The six scoring days of a week: Saturday..Thursday (never Friday). */
export function competitionDays(weekKey: string): string[] {
  return Array.from({ length: COMPETITION_DAYS }, (_, i) => addDays(weekKey, i));
}

export function isFriday(day: string): boolean {
  return dowOf(day) === 5;
}

export interface WeekStatus {
  week_key: string;
  days: string[];
  today: string;
  is_friday: boolean;
  /** live = Sat..Thu of this week; finished = Friday (results day). */
  phase: "live" | "finished";
  /** Scoring days left including today (0 on Friday). */
  days_left: number;
  next_week_key: string;
}

export function weekStatus(ms = Date.now()): WeekStatus {
  const today = dayKey(ms);
  const week = competitionWeekKey(ms);
  const days = competitionDays(week);
  const friday = isFriday(today);
  const idx = days.indexOf(today);
  return {
    week_key: week,
    days,
    today,
    is_friday: friday,
    phase: friday ? "finished" : "live",
    days_left: friday || idx < 0 ? 0 : COMPETITION_DAYS - idx,
    next_week_key: addDays(week, 7),
  };
}

/**
 * Scoring days already elapsed in a week at `ms` (Riyadh): Saturday = 1,
 * Monday = 3, Thursday..Friday and any past week = 6, a future week = 0.
 * Friday adds nothing — it is not a scoring day.
 */
export function elapsedCompetitionDays(weekKey: string, ms = Date.now()): number {
  const today = dayKey(ms);
  return competitionDays(weekKey).filter((d) => d <= today).length;
}

/** A past week is finished once its Thursday has fully passed (Riyadh). */
export function isWeekFinished(weekKey: string, ms = Date.now()): boolean {
  return dayKey(ms) > addDays(weekKey, COMPETITION_DAYS - 1);
}

export interface DayActivity {
  day: string;
  answered: number;
  correct: number;
  sets: number;
  /** Listening XP earned that day (summary audio); bonus only, see scoreDay. */
  listeningXp?: number;
}

export interface DayScore extends DayActivity {
  target: number;
  accuracy: number; // 0..1, 0 when nothing answered
  listeningBonus: number; // 0..10, separate from accuracy
  points: number; // 0..100
}

export function scoreDay(activity: DayActivity, target: number): DayScore {
  const answered = Math.max(0, activity.answered);
  const correct = Math.min(answered, Math.max(0, activity.correct));
  const accuracy = answered > 0 ? correct / answered : 0;
  const effort = target > 0 ? Math.min(1, answered / target) : 0;
  const listeningBonus = listeningCompetitionBonus(activity.listeningXp || 0);
  const points = Math.min(100, Math.round(1000 * effort * accuracy) / 10 + listeningBonus);
  return { ...activity, answered, correct, target, accuracy, listeningBonus, points };
}

export interface ChildWeekScore {
  child_id: string;
  target: number;
  days: DayScore[];
  /** 0..100, mean of the elapsed daily points (Saturday..today). */
  score: number;
  /** Scoring days counted in `score` (1 on Saturday … 6 from Thursday). */
  elapsed_days: number;
  answered: number;
  correct: number;
  sets: number;
  active_days: number;
}

/**
 * Score one child for one week. Activity outside Sat..Thu (Friday or any
 * other week) is ignored by construction: only the six days are read.
 */
export function scoreChildWeek(
  childId: string,
  gradeLevel: string | null | undefined,
  weekKey: string,
  activity: DayActivity[],
  elapsedDays: number = COMPETITION_DAYS,
  dailyGoalQuestions?: number | null,
  todayDay: string = dayKey()
): ChildWeekScore {
  const target = competitionTargetForChild(gradeLevel, dailyGoalQuestions);
  const byDay = new Map<string, DayActivity>();
  for (const a of activity) {
    const cur = byDay.get(a.day) || { day: a.day, answered: 0, correct: 0, sets: 0, listeningXp: 0 };
    cur.answered += a.answered;
    cur.correct += a.correct;
    cur.sets += a.sets;
    cur.listeningXp = (cur.listeningXp || 0) + (a.listeningXp || 0);
    byDay.set(a.day, cur);
  }
  const days = competitionDays(weekKey).map((day) =>
    scoreDay(byDay.get(day) || { day, answered: 0, correct: 0, sets: 0 }, target)
  );
  let elapsed = Math.min(COMPETITION_DAYS, Math.max(0, Math.trunc(elapsedDays)));
  // Today is still unfinished: it joins the denominator only when the
  // child already has counted activity today. Otherwise yesterday's
  // score stands all morning instead of dropping by a phantom zero.
  // The exclusion never drops the denominator below 1: at week start
  // (Saturday, the only elapsed day IS today) there is no earlier score
  // to protect, the day's points are 0 either way, and a 0 denominator
  // would make the week's mean undefined (0/0 = NaN) for any consumer
  // averaging over elapsed_days. This matches the "1 on Saturday"
  // contract below and honorBoard's own Math.max(1, …) elapsed.
  if (elapsed > 1) {
    const last = days[elapsed - 1];
    if (last.day === todayDay && last.answered <= 0 && (last.listeningXp || 0) <= 0) {
      elapsed -= 1;
    }
  }
  const score =
    elapsed > 0
      ? Math.round((days.slice(0, elapsed).reduce((s, d) => s + d.points, 0) / elapsed) * 10) / 10
      : 0;
  return {
    child_id: childId,
    target,
    days,
    score,
    elapsed_days: elapsed,
    answered: days.reduce((s, d) => s + d.answered, 0),
    correct: days.reduce((s, d) => s + d.correct, 0),
    sets: days.reduce((s, d) => s + d.sets, 0),
    active_days: days.filter((d) => d.answered > 0 || (d.listeningXp || 0) > 0).length,
  };
}

export type WeekOutcome =
  | { kind: "leader"; child_id: string }
  | { kind: "tie" }
  | { kind: "none" };

/** Leader/winner of a pair; exact score equality is a tie, both-zero is none. */
export function weekOutcome(a: ChildWeekScore, b: ChildWeekScore): WeekOutcome {
  if (a.score === 0 && b.score === 0) return { kind: "none" };
  if (a.score === b.score) return { kind: "tie" };
  return { kind: "leader", child_id: a.score > b.score ? a.child_id : b.child_id };
}

/**
 * Pick the competing pair from a family's children: the named pair
 * (Hazem vs Hudhaifa) when both are in the family, otherwise the first
 * two siblings. Returns null when the family has fewer than two children.
 */
export function pickPair<T extends { id: string }>(kids: T[]): [T, T] | null {
  if (kids.length < 2) return null;
  const a = kids.find((k) => k.id === PREFERRED_PAIR[0]);
  const b = kids.find((k) => k.id === PREFERRED_PAIR[1]);
  if (a && b) return [a, b];
  return [kids[0], kids[1]];
}

/** Ownership: a child may only see their own family's competition. */
export function canChildView(childId: string, familyChildIds: string[]): boolean {
  return familyChildIds.includes(childId);
}
