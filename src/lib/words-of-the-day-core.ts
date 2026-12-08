import { dayKey } from "./dates";

/**
 * Words of the day (كلمات اليوم) — pure selection core.
 *
 * Every study day (Saturday–Thursday, Asia/Riyadh) each child gets exactly
 * five new English words from the unit they are currently on at school.
 * Friday is a full rest day: no new words, no practice, no notifications.
 *
 * Current-unit determination (deterministic, from real data only):
 *   1. Finals-revision focus — while an enabled finals plan is running, the
 *      first focus unit of the next English revision day that still has
 *      unseen words. The plan's focus units are the weakest English units,
 *      so the daily words feed the same revision the parent approved.
 *   2. Recent activity frontier — the furthest unit in the grade sequence
 *      with real progress (>= 10 seen words), unseen words left, and word
 *      attempts in the last 21 days: how far school has actually reached.
 *   3. Progress frontier — same, without the recency requirement.
 *   4. Next unmastered unit — first unit in sequence with unseen words.
 *   5. Everything seen — first unit; the day's words recycle the weakest.
 *
 * Word selection: unseen words first, in curriculum order (unit sequence
 * starting at the current unit and advancing to the next units, wrapping
 * to earlier units only after the last one), then source page, difficulty,
 * creation order. Mastered/known words and words assigned on a previous
 * day are excluded — including the same word text appearing in another
 * unit (the books repeat words across units). If fewer than five new
 * words remain anywhere, the rest of the five recycle the weakest known
 * words and are labelled as review, never as new.
 */

export const WORDS_PER_DAY = 5;
/** Mastery box at/above which the app already counts a word as mastered. */
export const MASTERED_BOX = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

function dowOf(day: string): number {
  // Noon Riyadh keeps the UTC weekday equal to the Riyadh weekday.
  return new Date(`${day}T12:00:00+03:00`).getUTCDay(); // 0 Sun … 5 Fri … 6 Sat
}

export function addDays(day: string, n: number): string {
  return dayKey(new Date(`${day}T12:00:00+03:00`).getTime() + n * DAY_MS);
}

export function isFriday(day: string): boolean {
  return dowOf(day) === 5;
}

/** Study days are Saturday–Thursday. */
export function isStudyDay(day: string): boolean {
  return !isFriday(day);
}

/**
 * First spaced-repetition review day for words assigned on `day`: tomorrow,
 * except Thursday's words come back Saturday — Friday stays free.
 */
export function nextReviewDay(day: string): string {
  const next = addDays(day, 1);
  return isFriday(next) ? addDays(next, 1) : next;
}

/** Normalized word text for cross-unit duplicate detection. */
export function normalizeWordText(word: string): string {
  return String(word || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export type CurrentUnitSource =
  | "finals-focus"
  | "recent-activity"
  | "progress-frontier"
  | "next-unmastered"
  | "recycle";

export interface UnitSignal {
  id: string;
  name: string;
  /** Position in the grade sequence, 0-based. */
  sequence: number;
  totalWords: number;
  /** Words the child has never been assigned and has no progress on. */
  unseenWords: number;
  /** Words with real progress (attempted at least once). */
  seenWords: number;
  /** Riyadh day of the latest word attempt in this unit, if any. */
  lastAttemptDay: string | null;
  /** Rank in the finals plan's English focus list (0 = first), if listed. */
  finalsFocusRank: number | null;
}

export interface CurrentUnitPick {
  unit: UnitSignal;
  source: CurrentUnitSource;
}

export function pickCurrentUnit(units: UnitSignal[], today: string): CurrentUnitPick | null {
  const ordered = [...units].sort((a, b) => a.sequence - b.sequence);
  if (ordered.length === 0) return null;

  const focus = ordered
    .filter((u) => u.finalsFocusRank !== null && u.unseenWords > 0)
    .sort((a, b) => (a.finalsFocusRank ?? 99) - (b.finalsFocusRank ?? 99));
  if (focus.length > 0) return { unit: focus[0], source: "finals-focus" };

  const recentCutoff = addDays(today, -21);
  const frontier = ordered.filter((u) => u.seenWords >= 10 && u.unseenWords > 0);
  const recent = frontier.filter((u) => u.lastAttemptDay !== null && u.lastAttemptDay >= recentCutoff);
  if (recent.length > 0) return { unit: recent[recent.length - 1], source: "recent-activity" };
  if (frontier.length > 0) return { unit: frontier[frontier.length - 1], source: "progress-frontier" };

  const next = ordered.find((u) => u.unseenWords > 0);
  if (next) return { unit: next, source: "next-unmastered" };

  return { unit: ordered[0], source: "recycle" };
}

export interface CandidateWord {
  id: string;
  word: string;
  unitId: string;
  unitSequence: number;
  sourcePage: number | null;
  difficulty: number;
  createdAt: string;
  mastery: number;
  correct: number;
  wrong: number;
  /** Real progress exists (attempted, or a mastery box above zero). */
  known: boolean;
  /** Assigned as a word of the day on an earlier day. */
  previouslyAssigned: boolean;
  lastAssignedDay: string | null;
  /** Same word text is known or was assigned before, in any unit. */
  knownText: boolean;
}

export interface PickedWord {
  candidate: CandidateWord;
  source: "new" | "recycled";
}

function pageOf(c: CandidateWord): number {
  return c.sourcePage === null || c.sourcePage === undefined ? Number.MAX_SAFE_INTEGER : c.sourcePage;
}

function curriculumOrder(a: CandidateWord, b: CandidateWord): number {
  return (
    pageOf(a) - pageOf(b) ||
    a.difficulty - b.difficulty ||
    a.createdAt.localeCompare(b.createdAt) ||
    a.id.localeCompare(b.id)
  );
}

/** Weakest first: lowest box, most wrong, fewest correct, longest since assigned. */
function weakestOrder(a: CandidateWord, b: CandidateWord): number {
  return (
    a.mastery - b.mastery ||
    b.wrong - a.wrong ||
    a.correct - b.correct ||
    (a.lastAssignedDay || "").localeCompare(b.lastAssignedDay || "") ||
    a.unitSequence - b.unitSequence ||
    curriculumOrder(a, b)
  );
}

/**
 * Pick the day's words: new words from the current unit advancing through
 * the sequence (wrapping once), topped up with the weakest known words
 * labelled `recycled` only when the new pool runs out. Exactly `count`
 * words whenever the library holds that many distinct word texts.
 */
export function selectWordsOfDay(
  candidates: CandidateWord[],
  currentSequence: number,
  count = WORDS_PER_DAY
): PickedWord[] {
  const picked: PickedWord[] = [];
  const usedIds = new Set<string>();
  const usedTexts = new Set<string>();
  const take = (c: CandidateWord, source: "new" | "recycled") => {
    picked.push({ candidate: c, source });
    usedIds.add(c.id);
    usedTexts.add(normalizeWordText(c.word));
  };

  const sequences = [...new Set(candidates.map((c) => c.unitSequence))].sort((a, b) => a - b);
  const rotated = [
    ...sequences.filter((s) => s >= currentSequence),
    ...sequences.filter((s) => s < currentSequence),
  ];
  for (const seq of rotated) {
    if (picked.length >= count) break;
    const fresh = candidates
      .filter(
        (c) =>
          c.unitSequence === seq &&
          !c.known &&
          !c.previouslyAssigned &&
          !c.knownText &&
          !usedIds.has(c.id) &&
          !usedTexts.has(normalizeWordText(c.word))
      )
      .sort(curriculumOrder);
    for (const c of fresh) {
      if (picked.length >= count) break;
      if (usedTexts.has(normalizeWordText(c.word))) continue;
      take(c, "new");
    }
  }

  if (picked.length < count) {
    const recycle = candidates
      .filter((c) => !usedIds.has(c.id) && !usedTexts.has(normalizeWordText(c.word)))
      .sort(weakestOrder);
    for (const c of recycle) {
      if (picked.length >= count) break;
      if (usedTexts.has(normalizeWordText(c.word))) continue;
      take(c, "recycled");
    }
  }

  return picked;
}
