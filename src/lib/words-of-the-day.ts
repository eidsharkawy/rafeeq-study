import { dayKey } from "./dates";
import { getChildById, getDb, recordWordProgress } from "./db";
import { FOUNDATION_LIBRARY_ID } from "./grades";
import { placeholders, visibleFolders } from "./learning";
import {
  isFriday,
  nextReviewDay,
  normalizeWordText,
  pickCurrentUnit,
  selectWordsOfDay,
  WORDS_PER_DAY,
  type CandidateWord,
  type CurrentUnitSource,
  type UnitSignal,
} from "./words-of-the-day-core";

/**
 * Words of the day (كلمات اليوم) — storage + assignment.
 *
 * Additive only: one new lazy table `words_of_day` records each child's
 * five words per study day. Assignment happens on the first authenticated
 * child/parent view of the day and is idempotent per child+date (the
 * primary key plus a re-check inside the transaction), so refreshing or
 * re-logging in never duplicates or reshuffles the day's words.
 *
 * Spaced repetition uses the existing mechanism: every assigned word gets
 * a `word_progress` row (Leitner box 0 for new words) due on the next
 * study day, so it appears in the daily review on schedule and climbs the
 * usual ladder when answered there. Existing progress is never reset —
 * for a recycled word only an absent/later review date is pulled in.
 * Friday creates nothing and serves no practice.
 */

export const WORDS_OF_DAY_DDL = `
  CREATE TABLE IF NOT EXISTS words_of_day (
    child_id TEXT NOT NULL,
    day TEXT NOT NULL,
    word_id TEXT NOT NULL REFERENCES vocab_words(id) ON DELETE CASCADE,
    unit_folder_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'new',
    unit_source TEXT NOT NULL DEFAULT '',
    learned_at TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (child_id, day, word_id),
    UNIQUE (child_id, day, position)
  );
  CREATE INDEX IF NOT EXISTS idx_words_of_day_child_day ON words_of_day(child_id, day);
`;

let schemaReady = false;
export function ensureWordsOfDaySchema() {
  if (schemaReady) return;
  getDb().exec(WORDS_OF_DAY_DDL);
  schemaReady = true;
}
function db() {
  ensureWordsOfDaySchema();
  return getDb();
}

const nowIso = () => new Date().toISOString();

export interface WordOfDay {
  id: string;
  word: string;
  meaning_ar: string;
  phonetic_ar: string;
  syllables: string;
  part_of_speech: string;
  example_en: string;
  example_ar: string;
  emoji: string;
  difficulty: number;
  unit_id: string;
  unit_name: string;
  source: "new" | "recycled";
  learned: boolean;
  learned_at: string | null;
  mastery_level: number;
  next_review_at: string | null;
}

export interface WordsOfDayPayload {
  child_id: string;
  today: string;
  is_friday: boolean;
  unit: { id: string; name: string; source: CurrentUnitSource | "" } | null;
  words: WordOfDay[];
  total: number;
  learned_count: number;
  recycled_count: number;
  /** Riyadh day the words first come due in the daily review. */
  next_review_day: string | null;
}

interface UnitRow {
  id: string;
  name: string;
  sequence: number;
}

/**
 * The child's school English units in grade sequence: unit folders of the
 * child's grade library (or their own legacy folders) that hold words.
 * The foundation library is practice material, not the school unit, and
 * is excluded. Children whose English words sit directly in a subject
 * folder fall back to those subject folders as their "units".
 */
function englishUnits(childId: string): UnitRow[] {
  const folders = visibleFolders(childId).filter(
    (f) => f.subject_type === "english" && f.child_id !== FOUNDATION_LIBRARY_ID
  );
  const countWords = (ids: string[]) => {
    if (ids.length === 0) return new Map<string, number>();
    const rows = db()
      .prepare(
        `SELECT folder_id, COUNT(*) AS n FROM vocab_words WHERE folder_id IN (${placeholders(ids.length)}) GROUP BY folder_id`
      )
      .all(...ids) as Array<{ folder_id: string; n: number }>;
    return new Map(rows.map((r) => [r.folder_id, Number(r.n)]));
  };
  const bySequence = (a: (typeof folders)[number], b: (typeof folders)[number]) =>
    a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

  const units = folders.filter((f) => f.kind === "unit").sort(bySequence);
  const unitCounts = countWords(units.map((u) => u.id));
  const withWords = units.filter((u) => (unitCounts.get(u.id) || 0) > 0);
  if (withWords.length > 0) {
    return withWords.map((u, i) => ({ id: u.id, name: u.name, sequence: i }));
  }
  const subjects = folders.filter((f) => f.kind === "subject").sort(bySequence);
  const subjectCounts = countWords(subjects.map((s) => s.id));
  return subjects
    .filter((s) => (subjectCounts.get(s.id) || 0) > 0)
    .map((s, i) => ({ id: s.id, name: s.name, sequence: i }));
}

/** Finals-plan English focus unit names, nearest upcoming English day first. */
function finalsFocusNames(childId: string, today: string): string[] {
  const d = db();
  const hasTable = (name: string) =>
    Boolean(
      d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name)
    );
  if (!hasTable("finals_plans") || !hasTable("finals_plan_days")) return [];
  const plan = d
    .prepare("SELECT enabled FROM finals_plans WHERE child_id = ?")
    .get(childId) as { enabled: number } | undefined;
  if (!plan || !plan.enabled) return [];
  const row = d
    .prepare(
      `SELECT focus_json FROM finals_plan_days
       WHERE child_id = ? AND subject_type = 'english' AND day >= ?
       ORDER BY day ASC LIMIT 1`
    )
    .get(childId, today) as { focus_json: string } | undefined;
  if (!row) return [];
  try {
    const parsed = JSON.parse(row.focus_json);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

interface WordRow {
  id: string;
  folder_id: string;
  word: string;
  source_page: number | null;
  difficulty: number;
  created_at: string;
  mastery_level: number | null;
  correct_count: number | null;
  wrong_count: number | null;
  last_assigned_day: string | null;
}

function gatherCandidates(childId: string, units: UnitRow[], today: string) {
  const d = db();
  const seqOf = new Map(units.map((u) => [u.id, u.sequence]));
  const ids = units.map((u) => u.id);
  const rows = (
    ids.length
      ? d
          .prepare(
            `SELECT w.id, w.folder_id, w.word, w.source_page, w.difficulty, w.created_at,
                    wp.mastery_level, wp.correct_count, wp.wrong_count,
                    (SELECT MAX(wod.day) FROM words_of_day wod
                      WHERE wod.child_id = ? AND wod.word_id = w.id AND wod.day < ?) AS last_assigned_day
             FROM vocab_words w
             LEFT JOIN word_progress wp ON wp.word_id = w.id AND wp.child_id = ?
             WHERE w.folder_id IN (${placeholders(ids.length)})`
          )
          .all(childId, today, childId, ...ids)
      : []
  ) as unknown as WordRow[];

  const knownTexts = new Set<string>();
  for (const r of rows) {
    const known =
      Number(r.correct_count || 0) > 0 || Number(r.wrong_count || 0) > 0 || Number(r.mastery_level || 0) > 0;
    if (known || r.last_assigned_day) knownTexts.add(normalizeWordText(r.word));
  }

  const candidates: CandidateWord[] = rows.map((r) => ({
    id: r.id,
    word: r.word,
    unitId: r.folder_id,
    unitSequence: seqOf.get(r.folder_id) ?? 0,
    sourcePage: r.source_page,
    difficulty: Number(r.difficulty || 1),
    createdAt: r.created_at,
    mastery: Number(r.mastery_level || 0),
    correct: Number(r.correct_count || 0),
    wrong: Number(r.wrong_count || 0),
    known:
      Number(r.correct_count || 0) > 0 || Number(r.wrong_count || 0) > 0 || Number(r.mastery_level || 0) > 0,
    previouslyAssigned: Boolean(r.last_assigned_day),
    lastAssignedDay: r.last_assigned_day,
    knownText: knownTexts.has(normalizeWordText(r.word)),
  }));

  // Recent word activity per unit (real attempts only).
  const attempts = ids.length
    ? (d
        .prepare(
          `SELECT w.folder_id AS folder_id, MAX(wa.day) AS last_day
           FROM word_attempts wa JOIN vocab_words w ON w.id = wa.word_id
           WHERE wa.child_id = ? AND w.folder_id IN (${placeholders(ids.length)})
           GROUP BY w.folder_id`
        )
        .all(childId, ...ids) as Array<{ folder_id: string; last_day: string | null }>)
    : [];
  const lastAttempt = new Map(attempts.map((a) => [a.folder_id, a.last_day]));

  const focusNames = finalsFocusNames(childId, today);
  const signals: UnitSignal[] = units.map((u) => {
    const inUnit = candidates.filter((c) => c.unitId === u.id);
    const focusIdx = focusNames.indexOf(u.name);
    return {
      id: u.id,
      name: u.name,
      sequence: u.sequence,
      totalWords: inUnit.length,
      unseenWords: inUnit.filter((c) => !c.known && !c.previouslyAssigned && !c.knownText).length,
      seenWords: inUnit.filter((c) => c.known).length,
      lastAttemptDay: lastAttempt.get(u.id) || null,
      finalsFocusRank: focusIdx >= 0 ? focusIdx : null,
    };
  });

  return { candidates, signals };
}

function readAssignment(childId: string, today: string): WordsOfDayPayload | null {
  const rows = db()
    .prepare(
      `SELECT wod.word_id, wod.unit_folder_id, wod.source, wod.unit_source, wod.learned_at,
              w.word, w.meaning_ar, w.phonetic_ar, w.syllables, w.part_of_speech,
              w.example_en, w.example_ar, w.emoji, w.difficulty,
              f.name AS unit_name,
              COALESCE(wp.mastery_level, 0) AS mastery_level, wp.next_review_at
       FROM words_of_day wod
       JOIN vocab_words w ON w.id = wod.word_id
       LEFT JOIN folders f ON f.id = wod.unit_folder_id
       LEFT JOIN word_progress wp ON wp.word_id = wod.word_id AND wp.child_id = wod.child_id
       WHERE wod.child_id = ? AND wod.day = ?
       ORDER BY wod.position ASC`
    )
    .all(childId, today) as Array<Record<string, unknown>>;
  if (rows.length === 0) return null;
  const words: WordOfDay[] = rows.map((r) => ({
    id: String(r.word_id),
    word: String(r.word),
    meaning_ar: String(r.meaning_ar),
    phonetic_ar: String(r.phonetic_ar || ""),
    syllables: String(r.syllables || ""),
    part_of_speech: String(r.part_of_speech || ""),
    example_en: String(r.example_en || ""),
    example_ar: String(r.example_ar || ""),
    emoji: String(r.emoji || "📝"),
    difficulty: Number(r.difficulty || 1),
    unit_id: String(r.unit_folder_id),
    unit_name: String(r.unit_name || ""),
    source: r.source === "recycled" ? "recycled" : "new",
    learned: Boolean(r.learned_at),
    learned_at: (r.learned_at as string | null) || null,
    mastery_level: Number(r.mastery_level || 0),
    next_review_at: (r.next_review_at as string | null) || null,
  }));
  const first = rows[0];
  return {
    child_id: childId,
    today,
    is_friday: false,
    unit: {
      id: String(first.unit_folder_id),
      name: String(first.unit_name || ""),
      source: (String(first.unit_source || "") as CurrentUnitSource) || "",
    },
    words,
    total: words.length,
    learned_count: words.filter((w) => w.learned).length,
    recycled_count: words.filter((w) => w.source === "recycled").length,
    next_review_day: nextReviewDay(today),
  };
}

/**
 * Today's words for a child, assigning them on first view of a study day.
 * Friday returns an empty rest-day payload and creates nothing.
 */
export function getWordsOfDay(childId: string, nowMs = Date.now()): WordsOfDayPayload {
  const today = dayKey(nowMs);
  if (isFriday(today)) {
    return {
      child_id: childId,
      today,
      is_friday: true,
      unit: null,
      words: [],
      total: 0,
      learned_count: 0,
      recycled_count: 0,
      next_review_day: null,
    };
  }
  const existing = readAssignment(childId, today);
  if (existing) return existing;

  const units = englishUnits(childId);
  if (units.length === 0) {
    return {
      child_id: childId,
      today,
      is_friday: false,
      unit: null,
      words: [],
      total: 0,
      learned_count: 0,
      recycled_count: 0,
      next_review_day: null,
    };
  }

  const { candidates, signals } = gatherCandidates(childId, units, today);
  const pick = pickCurrentUnit(signals, today);
  if (!pick) {
    return {
      child_id: childId,
      today,
      is_friday: false,
      unit: null,
      words: [],
      total: 0,
      learned_count: 0,
      recycled_count: 0,
      next_review_day: null,
    };
  }
  const chosen = selectWordsOfDay(candidates, pick.unit.sequence, WORDS_PER_DAY);
  const dueDay = nextReviewDay(today);
  const dueAt = new Date(`${dueDay}T00:00:00+03:00`).toISOString();
  const createdAt = nowIso();
  const d = db();

  d.exec("BEGIN");
  try {
    // Re-check inside the transaction: a concurrent first view wins and
    // this call returns that same assignment instead of reshuffling.
    const raced = d
      .prepare("SELECT COUNT(*) AS n FROM words_of_day WHERE child_id = ? AND day = ?")
      .get(childId, today) as { n: number };
    if (Number(raced.n) === 0) {
      const insertAssignment = d.prepare(
        `INSERT INTO words_of_day (child_id, day, word_id, unit_folder_id, position, source, unit_source, learned_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`
      );
      const seedProgress = d.prepare(
        `INSERT INTO word_progress (child_id, word_id, mastery_level, correct_count, wrong_count, next_review_at, updated_at)
         VALUES (?, ?, 0, 0, 0, ?, ?)
         ON CONFLICT(child_id, word_id) DO UPDATE SET
           next_review_at = CASE
             WHEN word_progress.next_review_at IS NULL OR word_progress.next_review_at > excluded.next_review_at
             THEN excluded.next_review_at
             ELSE word_progress.next_review_at
           END,
           updated_at = excluded.updated_at`
      );
      chosen.forEach((c, i) => {
        insertAssignment.run(
          childId,
          today,
          c.candidate.id,
          c.candidate.unitId,
          i,
          c.source,
          pick.source,
          createdAt
        );
        seedProgress.run(childId, c.candidate.id, dueAt, createdAt);
      });
    }
    d.exec("COMMIT");
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }

  return (
    readAssignment(childId, today) || {
      child_id: childId,
      today,
      is_friday: false,
      unit: { id: pick.unit.id, name: pick.unit.name, source: pick.source },
      words: [],
      total: 0,
      learned_count: 0,
      recycled_count: 0,
      next_review_day: dueDay,
    }
  );
}

export type MarkLearnedResult =
  | { ok: true; alreadyLearned: boolean; payload: WordsOfDayPayload }
  | { ok: false; error: "friday" | "not-assigned" };

/**
 * Mark one of today's words learned. Idempotent: a second tap changes
 * nothing. Feeds the existing word-progress record as a correct answer
 * (not due yet, so no box promotion — the spaced schedule stands).
 */
export function markWordOfDayLearned(
  childId: string,
  wordId: string,
  nowMs = Date.now()
): MarkLearnedResult {
  const today = dayKey(nowMs);
  if (isFriday(today)) return { ok: false, error: "friday" };
  const d = db();
  const row = d
    .prepare("SELECT learned_at FROM words_of_day WHERE child_id = ? AND day = ? AND word_id = ?")
    .get(childId, today, wordId) as { learned_at: string | null } | undefined;
  if (!row) return { ok: false, error: "not-assigned" };
  if (row.learned_at) {
    return { ok: true, alreadyLearned: true, payload: getWordsOfDay(childId, nowMs) };
  }
  d.prepare(
    "UPDATE words_of_day SET learned_at = ? WHERE child_id = ? AND day = ? AND word_id = ? AND learned_at IS NULL"
  ).run(nowIso(), childId, today, wordId);
  recordWordProgress(wordId, true, "words-of-day", childId);
  return { ok: true, alreadyLearned: false, payload: getWordsOfDay(childId, nowMs) };
}

export interface ParentWordsOfDayChild {
  child: { id: string; name: string; avatar: string; color: string; grade_level: string };
  words_of_day: WordsOfDayPayload;
}

/** Today's words for every child of this parent (ownership by parent_id). */
export function getWordsOfDayForParent(
  parentId: string,
  nowMs = Date.now()
): { today: string; is_friday: boolean; children: ParentWordsOfDayChild[] } {
  const today = dayKey(nowMs);
  const kids = db()
    .prepare(
      "SELECT id, name, avatar, color, grade_level FROM children WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC"
    )
    .all(parentId) as Array<{
    id: string;
    name: string;
    avatar: string;
    color: string;
    grade_level: string;
  }>;
  return {
    today,
    is_friday: isFriday(today),
    children: kids
      .filter((k) => getChildById(k.id))
      .map((k) => ({ child: k, words_of_day: getWordsOfDay(k.id, nowMs) })),
  };
}
