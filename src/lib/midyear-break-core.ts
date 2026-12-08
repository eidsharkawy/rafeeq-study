import { dayKey } from "./dates";

/**
 * Mid-year break light plan (خطة إجازة نصف السنة) — pure schedule/selection core.
 *
 * After the written finals the child keeps a very light touch: three short
 * review sets a week (parent picks the three days, default Saturday / Monday /
 * Wednesday), starting 8 January 2027. 8 January 2027 is itself a Friday, and
 * Friday is always a full rest day, so the first set can only land on the
 * first chosen day on/after the start (Saturday 9 January with the defaults).
 *
 * No pressure by design: there is no streak to lose, no penalty, and a missed
 * day is simply skipped — the next scheduled day serves its own short set,
 * never a catch-up pileup. Sets target recorded weak topics, spaced-repetition
 * items that are due, weak words and weak times facts; when the evidence is
 * thin the set covers subjects evenly instead.
 */

export const MIDYEAR_START_DATE = "2027-01-08";
/** Weekdays the parent may pick (0 = Sunday … 6 = Saturday). Friday (5) is never allowed. */
export const MIDYEAR_PICKABLE_DAYS = [6, 0, 1, 2, 3, 4] as const;
export const MIDYEAR_DEFAULT_DAYS: number[] = [6, 1, 3]; // Saturday, Monday, Wednesday
export const MIDYEAR_DAYS_PER_WEEK = 3;
export const MIDYEAR_SET_SIZE = 6;
export const MIDYEAR_MIN_SET_SIZE = 5;
export const MIDYEAR_MAX_SET_SIZE = 8;

const DAY_MS = 24 * 60 * 60 * 1000;
export const AR_WEEKDAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** Weekday of a yyyy-mm-dd day key in Riyadh time (0 = Sunday … 5 = Friday … 6 = Saturday). */
export function weekdayOf(day: string): number {
  return new Date(`${day}T12:00:00+03:00`).getUTCDay();
}
export function arabicWeekday(day: string): string {
  return AR_WEEKDAYS[weekdayOf(day)];
}
export function addDays(day: string, n: number): string {
  return dayKey(Date.parse(`${day}T12:00:00+03:00`) + n * DAY_MS);
}
export function isFriday(day: string): boolean {
  return weekdayOf(day) === 5;
}
export function isValidDayKey(day: unknown): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = new Date(`${day}T12:00:00+03:00`);
  return !Number.isNaN(parsed.getTime()) && dayKey(parsed.getTime()) === day;
}

export type NormalizeDaysResult =
  | { ok: true; days: number[] }
  | { ok: false; error: "friday" | "count" | "invalid" };

/**
 * Validate the parent's three chosen weekdays. Friday is rejected outright
 * (never silently normalized into another day), duplicates collapse before
 * the count check, and exactly three distinct non-Friday days are required.
 * The result is ordered Saturday-first, the family's week order.
 */
export function normalizeMidyearDays(input: unknown): NormalizeDaysResult {
  if (!Array.isArray(input)) return { ok: false, error: "invalid" };
  const nums: number[] = [];
  for (const value of input) {
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 6) return { ok: false, error: "invalid" };
    if (n === 5) return { ok: false, error: "friday" };
    if (!nums.includes(n)) nums.push(n);
  }
  if (nums.length !== MIDYEAR_DAYS_PER_WEEK) return { ok: false, error: "count" };
  const order = [6, 0, 1, 2, 3, 4];
  return { ok: true, days: nums.sort((a, b) => order.indexOf(a) - order.indexOf(b)) };
}

export interface MidyearSettings {
  enabled: boolean;
  /** Exactly three weekdays, never Friday. */
  days: number[];
  startDate: string;
  endDate: string | null;
}

export const DEFAULT_MIDYEAR_SETTINGS: MidyearSettings = {
  enabled: true,
  days: [...MIDYEAR_DEFAULT_DAYS],
  startDate: MIDYEAR_START_DATE,
  endDate: null,
};

export type MidyearDayState =
  | "disabled"
  | "upcoming"
  | "ended"
  | "friday"
  | "rest"
  | "scheduled";

/** What a given Riyadh day means for the plan. Friday wins over everything but disabled/upcoming/ended. */
export function midyearDayState(settings: MidyearSettings, day: string): MidyearDayState {
  if (!settings.enabled) return "disabled";
  if (day < settings.startDate) return "upcoming";
  if (settings.endDate && day > settings.endDate) return "ended";
  if (isFriday(day)) return "friday";
  return settings.days.includes(weekdayOf(day)) ? "scheduled" : "rest";
}

/** Every scheduled day in [from, to] inclusive. Fridays can never appear. */
export function scheduledDaysBetween(settings: MidyearSettings, from: string, to: string): string[] {
  const out: string[] = [];
  const start = from < settings.startDate ? settings.startDate : from;
  const end = settings.endDate && settings.endDate < to ? settings.endDate : to;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (settings.days.includes(weekdayOf(d)) && !isFriday(d)) out.push(d);
  }
  return out;
}

/** First scheduled day strictly after `day` (or on/after it with `inclusive`), honoring start/end. */
export function nextScheduledDay(
  settings: MidyearSettings,
  day: string,
  inclusive = false
): string | null {
  if (!settings.enabled) return null;
  let d = inclusive ? day : addDays(day, 1);
  if (d < settings.startDate) d = settings.startDate;
  for (let i = 0; i < 370; i++) {
    if (settings.endDate && d > settings.endDate) return null;
    if (settings.days.includes(weekdayOf(d)) && !isFriday(d)) return d;
    d = addDays(d, 1);
  }
  return null;
}

// ============================================================================ set selection

export type MidyearItemKind = "question" | "word" | "times";

export interface MidyearCandidate {
  kind: MidyearItemKind;
  id: string;
  /** Subject/folder label used for even coverage. */
  subject: string;
  /** Weakness evidence (lapses / wrong counts). 0 = no recorded weakness. */
  weakness: number;
  /** Spaced-repetition due on/before the set day. */
  due: boolean;
  /** Served in the previous mid-year set — deprioritized, never banned. */
  recentlyAssigned: boolean;
}

export interface PickedMidyearCandidate {
  candidate: MidyearCandidate;
  source: "weak" | "due" | "even";
}

const KIND_CAPS_FIRST_PASS: Record<MidyearItemKind, number> = { question: 3, word: 2, times: 1 };
const KIND_ORDER: Record<MidyearItemKind, number> = { question: 0, word: 1, times: 2 };

function targetedOrder(a: MidyearCandidate, b: MidyearCandidate): number {
  return (
    Number(b.due) - Number(a.due) ||
    Number(a.recentlyAssigned) - Number(b.recentlyAssigned) ||
    b.weakness - a.weakness ||
    KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Pick one short set deterministically: due/weak items first (mixed kinds —
 * at most 3 questions, 2 words, 1 times fact on the first pass, relaxed only
 * if the targeted pool runs dry), then an even-coverage fill that rotates
 * through subjects so no subject monopolizes a thin-evidence day. The same
 * candidates + day always produce the same set; a missed day changes nothing
 * about the next day's size (no catch-up).
 */
export function selectMidyearSet(
  candidates: MidyearCandidate[],
  day: string,
  size = MIDYEAR_SET_SIZE
): PickedMidyearCandidate[] {
  const target = Math.max(1, Math.min(MIDYEAR_MAX_SET_SIZE, size));
  const picked: PickedMidyearCandidate[] = [];
  const used = new Set<string>();
  const keyOf = (c: MidyearCandidate) => `${c.kind}:${c.id}`;
  const take = (c: MidyearCandidate, source: PickedMidyearCandidate["source"]) => {
    picked.push({ candidate: c, source });
    used.add(keyOf(c));
  };

  const targeted = candidates
    .filter((c) => c.due || c.weakness > 0)
    .sort(targetedOrder);
  const kindCount = (kind: MidyearItemKind) =>
    picked.filter((p) => p.candidate.kind === kind).length;

  for (const c of targeted) {
    if (picked.length >= target) break;
    if (kindCount(c.kind) >= KIND_CAPS_FIRST_PASS[c.kind]) continue;
    take(c, c.due ? "due" : "weak");
  }
  if (picked.length < target) {
    for (const c of targeted) {
      if (picked.length >= target) break;
      if (used.has(keyOf(c))) continue;
      take(c, c.due ? "due" : "weak");
    }
  }

  if (picked.length < target) {
    // Even coverage: rotate the subject order by the day so consecutive
    // thin-evidence sets start from different subjects.
    const rest = candidates.filter((c) => !used.has(keyOf(c)));
    const subjects = [...new Set(rest.map((c) => c.subject))].sort((a, b) => a.localeCompare(b));
    if (subjects.length > 0) {
      const dayNumber = Math.floor(Date.parse(`${day}T12:00:00+03:00`) / DAY_MS);
      const rotate = ((dayNumber % subjects.length) + subjects.length) % subjects.length;
      const rotated = [...subjects.slice(rotate), ...subjects.slice(0, rotate)];
      const bySubject = new Map<string, MidyearCandidate[]>();
      for (const subject of rotated) {
        bySubject.set(
          subject,
          rest
            .filter((c) => c.subject === subject)
            .sort(
              (a, b) =>
                Number(a.recentlyAssigned) - Number(b.recentlyAssigned) ||
                KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
                a.id.localeCompare(b.id)
            )
        );
      }
      let progressed = true;
      while (picked.length < target && progressed) {
        progressed = false;
        for (const subject of rotated) {
          if (picked.length >= target) break;
          const queue = bySubject.get(subject)!;
          const next = queue.find((c) => !used.has(keyOf(c)));
          if (next) {
            take(next, "even");
            progressed = true;
          }
        }
      }
    }
  }

  return picked.slice(0, target);
}
