/**
 * استرجاع النقط — pure rules (client-safe, unit-tested).
 *
 * Fairness model: XP is never deducted for a wrong answer, so a mistake
 * "loses" the points the child could have earned. Each open mistake carries
 * POINTS_PER_MISTAKE pending points; answering that same question correctly
 * (mistake-notebook test, Saturday test, smart bank, or any later quiz)
 * returns exactly those points — never more than was lost on that question.
 * A wrong answer inside a recovery test loses nothing extra: the pending
 * points stay waiting. Anti-farming: pending never stacks above one
 * mistake's worth per question, a question recovered today cannot create
 * new pending points until tomorrow, and pre-mastery recovery XP has a
 * daily cap. Mastering the question (two correct in a row, any source)
 * always pays the full remainder: a mastered question leaves the open
 * notebook, so capping its points would strand them with no way back.
 */

export const POINTS_PER_MISTAKE = 3;
export const RECOVERY_DAILY_CAP = 30;

/** Sources that are themselves a re-test of known mistakes. */
export const RECOVERY_SOURCES = new Set(["mistakes", "saturday-test", "smart-bank"]);

export interface RecoveryState {
  pending: number;
  recoveredTotal: number;
  lastRecoveredDay: string | null;
}

export type RecoveryEvent =
  | { type: "wrong"; source: string; today: string }
  | { type: "correct"; granted: number; today: string };

/**
 * Next pending-points state for one question. `granted` on a correct answer
 * is how much XP the daily cap actually allowed (0..pending); any remainder
 * stays pending for a later day.
 */
export function nextRecoveryState(
  prev: RecoveryState | null,
  event: RecoveryEvent
): RecoveryState {
  const base: RecoveryState = prev ?? { pending: 0, recoveredTotal: 0, lastRecoveredDay: null };
  if (event.type === "wrong") {
    if (RECOVERY_SOURCES.has(event.source)) {
      // Recovery test: no extra loss. A notebook question was wrong before,
      // so it carries its points even if seeding never ran for it.
      return { ...base, pending: Math.max(base.pending, POINTS_PER_MISTAKE) };
    }
    if (base.lastRecoveredDay === event.today) {
      // Already recovered today: a fresh mistake today earns pending points
      // only from tomorrow, so wrong→correct loops cannot farm points.
      return base;
    }
    return { ...base, pending: Math.max(base.pending, POINTS_PER_MISTAKE) };
  }
  const granted = Math.max(0, Math.min(Math.round(event.granted), base.pending));
  if (granted === 0) return base;
  return {
    pending: base.pending - granted,
    recoveredTotal: base.recoveredTotal + granted,
    lastRecoveredDay: event.today,
  };
}

/** Encouraging Arabic line after an answer in the recovery test. */
export function recoveryFeedback(correct: boolean, recoveredPoints: number, pendingPoints: number): string {
  if (correct && recoveredPoints > 0)
    return `🎉 برافو! رجعتلك ${recoveredPoints} ${recoveredPoints === 1 ? "نقطة" : "نقط"} — صلحت غلطتك بنفسك`;
  if (correct) return "صح! أحسنت يا بطل";
  if (pendingPoints > 0)
    return `ما خسرتش نقط زيادة — الـ${pendingPoints} نقط لسه مستنياك، حاول تاني وهترجعهم`;
  return "لسه غلط — بص على الإجابة الصح وحاول تاني";
}
