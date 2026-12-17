/**
 * سماع ملخص الدرس الصوتي — pure scoring core.
 *
 * XP is proportional to REAL covered listening (the union of playback
 * intervals the server accepted from heartbeats), never to a play tap:
 *   full lesson XP  = clamp(round(durationSec / 30), 5, 20)
 *                     (a 2½-minute summary = 5, 5 minutes = 10, 10+ = 20)
 *   entitled XP     = floor(todayCap × min(1, covered / (0.85 × duration)))
 *                     so finishing ~85% of the lesson pays the full amount
 *                     (the tail/intro seconds never block the reward), and
 *                     partial listening pays proportionally.
 *   todayCap        = full XP the first day this lesson is ever heard,
 *                     half (ceil) on later days — reviewing is still
 *                     rewarded, but farming the same lesson is not.
 *   daily cap       = 30 listening XP/day across all lessons.
 *
 * Competition: listening is a SEPARATE bonus, never answered/correct, so
 * accuracy is untouched: bonus = min(10, floor(listeningXpToday / 2))
 * added to the day's points (capped at 100). Listening alone tops out at
 * 10/100 — it can break a tie, it cannot beat actually solving.
 */

export const LISTEN_XP_DAILY_CAP = 30;
export const LISTEN_COMPETITION_BONUS_CAP = 10;
/** Coverage fraction of the lesson that pays the full amount. */
export const LISTEN_FULL_COVERAGE = 0.85;

export function listenFullXp(durationSec: number): number {
  const d = Number(durationSec);
  if (!Number.isFinite(d) || d <= 0) return 0;
  return Math.min(20, Math.max(5, Math.round(d / 30)));
}

/** Per-lesson cap for one day: full first time ever, half on review days. */
export function listenLessonCapToday(durationSec: number, heardBeforeToday: boolean): number {
  const full = listenFullXp(durationSec);
  return heardBeforeToday ? Math.ceil(full / 2) : full;
}

export function listenEntitledXp(args: {
  durationSec: number;
  coveredSec: number;
  heardBeforeToday: boolean;
}): number {
  const { durationSec, coveredSec } = args;
  if (!(durationSec > 0) || !(coveredSec > 0)) return 0;
  // A few stray seconds (accidental tap) earn nothing.
  if (coveredSec < Math.min(20, durationSec * 0.2)) return 0;
  const cap = listenLessonCapToday(durationSec, args.heardBeforeToday);
  const ratio = Math.min(1, coveredSec / (LISTEN_FULL_COVERAGE * durationSec));
  return Math.floor(cap * ratio);
}

/** Separate competition bonus from today's listening XP (0..10). */
export function listeningCompetitionBonus(listenXpToday: number): number {
  const xp = Math.max(0, Math.floor(Number(listenXpToday) || 0));
  return Math.min(LISTEN_COMPETITION_BONUS_CAP, Math.floor(xp / 2));
}

export type ListenInterval = [number, number];

/** Merge [start,end] intervals; returns sorted disjoint intervals. */
export function mergeListenIntervals(intervals: ListenInterval[]): ListenInterval[] {
  const clean = intervals
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s)
    .map(([s, e]) => [Math.max(0, s), e] as ListenInterval)
    .sort((a, b) => a[0] - b[0]);
  const out: ListenInterval[] = [];
  for (const iv of clean) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1] + 0.5) last[1] = Math.max(last[1], iv[1]);
    else out.push([...iv]);
  }
  return out;
}

export function listenCoveredSec(intervals: ListenInterval[]): number {
  return mergeListenIntervals(intervals).reduce((sum, [s, e]) => sum + (e - s), 0);
}

/**
 * Is one heartbeat step creditable listening? The playhead may only move
 * as far as real elapsed wall time allows (at the reported playback rate,
 * small slack for timer jitter): seeking to the end, replaying instantly,
 * or a forged position jump earns nothing for that step. Muted / zero
 * volume earns nothing. Re-listening an already-covered span is handled
 * by the interval union, so it adds no new coverage.
 */
export function creditableListenInterval(args: {
  prevPosSec: number;
  posSec: number;
  wallSec: number;
  rate: number;
  muted: boolean;
  volume: number;
  durationSec: number;
}): ListenInterval | null {
  const { prevPosSec, posSec, wallSec, muted, volume, durationSec } = args;
  if (muted || !(volume > 0)) return null;
  if (![prevPosSec, posSec, wallSec, durationSec].every(Number.isFinite)) return null;
  if (durationSec <= 0 || wallSec <= 0 || wallSec > 180) return null;
  const delta = posSec - prevPosSec;
  if (delta <= 0) return null;
  const rate = Math.min(1.5, Math.max(0.5, Number(args.rate) || 1));
  if (delta > wallSec * rate * 1.15 + 2.5) return null; // seek / forged jump
  const start = Math.min(Math.max(0, prevPosSec), durationSec);
  const end = Math.min(Math.max(0, posSec), durationSec);
  return end > start ? [start, end] : null;
}
