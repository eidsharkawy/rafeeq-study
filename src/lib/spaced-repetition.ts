/**
 * Unified spaced-repetition schedule (phase 3).
 *
 * One ladder for every kind of item — weak words (Leitner boxes), missed
 * questions/cards (item_reviews) and multiplication facts (tt_facts stages):
 *
 *   wrong            -> back tomorrow (1 day), schedule restarts
 *   correct (due)    -> 3 days, then a week (7), then 14, 30, 60, 120
 *   wrong after progress -> back to the start (tomorrow)
 *
 * Existing rows keep their stored due dates untouched; the ladder only
 * decides the *next* date when an item is answered again, so nothing that
 * is due today gets postponed by this change.
 */

export const SPACED_INTERVAL_DAYS = [1, 3, 7, 14, 30, 60, 120] as const;

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Next interval (days) for a question/card given its current interval.
 * Wrong always restarts at 1 day. Correct climbs to the first rung above
 * the current interval (a brand-new item, interval 0, goes to 3 days —
 * it was just answered right, so tomorrow would be too soon; an item that
 * was wrong yesterday has interval 1 and climbs to 3, then 7, ...).
 * Legacy intervals from the old SM-2 growth (e.g. 8, 21) climb to the
 * next rung above them (14, 30).
 */
export function nextIntervalDays(currentIntervalDays: number, correct: boolean): number {
  if (!correct) return SPACED_INTERVAL_DAYS[0];
  const current = Math.max(1, Number(currentIntervalDays) || 0);
  for (const rung of SPACED_INTERVAL_DAYS) {
    if (rung > current) return rung;
  }
  return SPACED_INTERVAL_DAYS[SPACED_INTERVAL_DAYS.length - 1];
}

/**
 * Leitner boxes 0-5 (stored in word_progress.mastery_level) mapped onto the
 * same ladder: box 0 = wrong yesterday, come back tomorrow; each correct
 * due review climbs one box: 3 days, a week, 14, 30, 60.
 */
export const WORD_BOX_INTERVAL_DAYS = [1, 3, 7, 14, 30, 60] as const;

export interface WordSchedule {
  mastery: number;
  /** Days until the next review, or null to keep the existing date. */
  intervalDays: number | null;
}

/**
 * Decide a word's next box/date.
 * - Correct while due (or in a deliberate focus review): climb one box.
 * - Correct before it is due (cramming in a word game): counted by the
 *   caller, but no promotion and the date stays — spacing only works if
 *   the gap is real.
 * - Wrong: drop two boxes (one if it was not due yet) and come back
 *   tomorrow, whatever the box — the schedule restarts from a near date.
 */
export function scheduleWord(
  mastery: number,
  correct: boolean,
  isDue: boolean,
  deliberateReview = false
): WordSchedule {
  const box = Math.min(5, Math.max(0, Math.round(Number(mastery) || 0)));
  if (correct) {
    if (!isDue && !deliberateReview) return { mastery: box, intervalDays: null };
    const next = Math.min(5, box + 1);
    return { mastery: next, intervalDays: WORD_BOX_INTERVAL_DAYS[next] };
  }
  const next = Math.max(0, box - (isDue || deliberateReview ? 2 : 1));
  return { mastery: next, intervalDays: SPACED_INTERVAL_DAYS[0] };
}

/**
 * Multiplication facts: review_stage 1..N on the same ladder
 * (1, 3, 7, 14, 30 days); a correct review at the last stage clears the
 * fact (stage 0, no date). Wrong anywhere restarts at stage 1 / tomorrow.
 */
export const TIMES_REVIEW_DAYS = [1, 3, 7, 14, 30] as const;

export interface TimesSchedule {
  stage: number;
  /** Days until the next review, or null to keep the existing date / clear it. */
  intervalDays: number | null;
  cleared: boolean;
}

export function scheduleTimesFact(
  stage: number,
  correct: boolean,
  isDue: boolean,
  deliberateReview = false
): TimesSchedule {
  const current = Math.max(0, Math.round(Number(stage) || 0));
  if (!correct) return { stage: 1, intervalDays: TIMES_REVIEW_DAYS[0], cleared: false };
  // A correct answer outside a review (table test, speed run) or before the
  // fact is due does not advance the schedule.
  if (current === 0 || (!isDue && !deliberateReview)) {
    return { stage: current, intervalDays: null, cleared: false };
  }
  if (current >= TIMES_REVIEW_DAYS.length) return { stage: 0, intervalDays: null, cleared: true };
  const next = current + 1;
  return { stage: next, intervalDays: TIMES_REVIEW_DAYS[next - 1], cleared: false };
}
