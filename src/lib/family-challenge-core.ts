import {
  addDays,
  competitionWeekKey,
  isWeekFinished,
  type ChildWeekScore,
} from "./sibling-competition-core";

/**
 * تحدي العيلة الأسبوعي (idea 3) — pure core, no DB.
 *
 * Extends the existing two-player sibling competition to the whole family:
 * every child of the parent is ranked with the SAME level-normalized score
 * (sibling-competition-core: each child plays against their own age/grade
 * daily target, Friday excluded), so a younger child can top the table with
 * fewer raw answers. The winner(s) of a FINISHED week pick one small reward
 * from options the parent set (or the defaults below). A tie means every
 * tied child is a winner and each picks their own reward — nobody loses a
 * tie-break coin flip. An all-zero week has no winner and no reward.
 */

export const DEFAULT_PRIZE_OPTIONS = [
  "🍔 عزومة على وجبة من بره",
  "⚽ يروح الملعب يوم الجمعة",
  "🎮 يلعب بلايستيشن يوم الخميس",
  "💵 ياخد 10 ريال",
  "📱 يلعب شوية على الجوال",
] as const;

export const PRIZE_OPTIONS_MIN = 2;
export const PRIZE_OPTIONS_MAX = 5;
export const PRIZE_OPTION_MAX_LEN = 60;
/** Parent may set options / winner may claim for this many weeks back. */
export const PRIZE_WEEKS_BACK = 4;

export interface RankedChild<T> {
  child: T;
  score: ChildWeekScore;
  /** 1-based; equal scores share the same rank (1, 1, 3 …). */
  rank: number;
  isLeader: boolean;
}

/**
 * Rank all children by fair score desc. Ties share a rank; ordering inside
 * a tie keeps the family's own order (sort_order) so it is stable.
 * `isLeader` is false for everyone when the top score is 0 (nobody played).
 */
export function rankFamily<T>(
  entries: Array<{ child: T; score: ChildWeekScore }>
): Array<RankedChild<T>> {
  const sorted = entries
    .map((e, i) => ({ ...e, i }))
    .sort((a, b) => b.score.score - a.score.score || a.i - b.i);
  const top = sorted.length ? sorted[0].score.score : 0;
  let prevScore: number | null = null;
  let prevRank = 0;
  return sorted.map((e, idx) => {
    const rank = prevScore !== null && e.score.score === prevScore ? prevRank : idx + 1;
    prevScore = e.score.score;
    prevRank = rank;
    return {
      child: e.child,
      score: e.score,
      rank,
      isLeader: top > 0 && e.score.score === top,
    };
  });
}

/** Winner child ids of a week: leaders only once finished, [] otherwise. */
export function winnerIds<T extends { id: string }>(
  ranked: Array<RankedChild<T>>,
  weekKey: string,
  ms = Date.now()
): string[] {
  if (!isWeekFinished(weekKey, ms)) return [];
  return ranked.filter((r) => r.isLeader).map((r) => r.child.id);
}

export type PrizeOptionsResult =
  | { ok: true; options: string[] }
  | { ok: false; error: string };

/** Validate parent-supplied prize options: 2..5 unique short labels. */
export function validatePrizeOptions(input: unknown): PrizeOptionsResult {
  if (!Array.isArray(input)) return { ok: false, error: "اختيارات المكافأة لازم تكون قائمة" };
  const options: string[] = [];
  for (const raw of input) {
    const text = String(raw ?? "").trim().replace(/\s+/g, " ");
    if (!text) continue;
    if (text.length > PRIZE_OPTION_MAX_LEN) {
      return { ok: false, error: `كل مكافأة بحد أقصى ${PRIZE_OPTION_MAX_LEN} حرف` };
    }
    if (!options.includes(text)) options.push(text);
  }
  if (options.length < PRIZE_OPTIONS_MIN) {
    return { ok: false, error: `لازم اختيارين على الأقل عشان الفائز يختار` };
  }
  if (options.length > PRIZE_OPTIONS_MAX) {
    return { ok: false, error: `بحد أقصى ${PRIZE_OPTIONS_MAX} اختيارات` };
  }
  return { ok: true, options };
}

/**
 * A week key is usable for prizes when it is a real competition Saturday,
 * not in the future, and at most PRIZE_WEEKS_BACK weeks before this week.
 */
export function isPrizeWeekKey(weekKey: string, ms = Date.now()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekKey)) return false;
  // Round-trip through the calendar: only Saturdays are their own week key.
  const noon = Date.parse(`${weekKey}T12:00:00+03:00`);
  if (!Number.isFinite(noon) || competitionWeekKey(noon) !== weekKey) return false;
  const current = competitionWeekKey(ms);
  return weekKey <= current && weekKey >= addDays(current, -7 * PRIZE_WEEKS_BACK);
}

export type PrizeClaimCheck =
  | { ok: true }
  | { ok: false; error: string; status: 400 | 403 | 409 };

/**
 * May this child claim a prize for this week right now? Pure decision so
 * the route/server share one rule: week finished, child is a winner,
 * option is one of the offered ones, and they have not already chosen
 * (a choice is final — changing it is a parent conversation, not a tap).
 */
export function checkPrizeClaim(input: {
  weekKey: string;
  childId: string;
  winners: string[];
  options: string[];
  chosenOption: string | null;
  alreadyChosen: boolean;
  ms?: number;
}): PrizeClaimCheck {
  const ms = input.ms ?? Date.now();
  if (!isPrizeWeekKey(input.weekKey, ms)) {
    return { ok: false, error: "الأسبوع ده مش متاح لاختيار مكافأة", status: 400 };
  }
  if (!isWeekFinished(input.weekKey, ms)) {
    return { ok: false, error: "المسابقة لسه شغالة — الاختيار بعد ما الأسبوع يخلص", status: 409 };
  }
  if (!input.winners.includes(input.childId)) {
    return { ok: false, error: "المكافأة دي من نصيب بطل الأسبوع بس", status: 403 };
  }
  if (input.alreadyChosen) {
    return { ok: false, error: "إنت اخترت مكافأتك خلاص 🎉", status: 409 };
  }
  if (!input.chosenOption || !input.options.includes(input.chosenOption)) {
    return { ok: false, error: "اختار مكافأة من الاختيارات المعروضة", status: 400 };
  }
  return { ok: true };
}
