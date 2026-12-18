import crypto from "node:crypto";
import {
  archivedFolderIds,
  contentOwnerIdsForChild,
  getCardMastery,
  getChildById,
  getDb,
  libraryIdForChild,
  recordPracticeSession,
  recordWordProgress,
  setCardMastery,
  wordsWithProgressSql,
} from "./db";
import { dayKey, endOfTodayIso } from "./dates";
import { awardActivityXp, awardSessionXp, awardWordXp, grantBadge, sessionXpStatus } from "./gamification";
import { isTimesTablesGrade } from "./grades";
import { clampSecondsPerQuestion, mockExamDefaultsForGrade, mockExamSecondsLeft, type MockExamDefaults } from "./mock-exam-core";
import { factAnswer } from "./times-content";
import { normalizeAnswer } from "./learn-shared";
import { nextIntervalDays } from "./spaced-repetition";
import { ensureTimesSchema, getTimesFocus, gradeAnswers, recordAnswers } from "./times-tables";
import { CHOICE_ONLY_SQL, ensureChoiceQuestion, isChoiceQuestionRow, isCorruptChoiceQuestion } from "./quiz-choice-helper";
import { MISTAKE_NOTEBOOK_DDL, nextMistakeState, type MistakeState } from "./eight-ideas-core";
import { recordRecoveryAnswer, type RecoveryAnswerResult } from "./points-recovery";
import { competitionActivityFor } from "./competition-activity";
import { competitionDays, elapsedCompetitionDays, scoreChildWeek } from "./sibling-competition-core";

export { normalizeAnswer };

// ============================================================================ schema
//
// Additive only: new tables created lazily (IF NOT EXISTS). Nothing existing is altered.

export const LEARNING_DDL = `
  CREATE TABLE IF NOT EXISTS item_reviews (
    child_id TEXT NOT NULL,
    item_type TEXT NOT NULL,
    item_id TEXT NOT NULL,
    ease REAL NOT NULL DEFAULT 2.5,
    interval_days REAL NOT NULL DEFAULT 0,
    reps INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    due_at TEXT NOT NULL,
    last_result INTEGER NOT NULL DEFAULT 0,
    last_source TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, item_type, item_id)
  );
  CREATE INDEX IF NOT EXISTS idx_item_reviews_due ON item_reviews(child_id, due_at);
  CREATE TABLE IF NOT EXISTS daily_review_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    child_id TEXT NOT NULL,
    day TEXT NOT NULL,
    item_type TEXT NOT NULL,
    item_id TEXT NOT NULL,
    correct INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_daily_review_log ON daily_review_log(child_id, day);
  CREATE TABLE IF NOT EXISTS mock_exams (
    id TEXT PRIMARY KEY,
    child_id TEXT NOT NULL,
    subject_folder_id TEXT NOT NULL,
    title TEXT NOT NULL,
    unit_ids_json TEXT NOT NULL DEFAULT '[]',
    question_ids_json TEXT NOT NULL DEFAULT '[]',
    answers_json TEXT NOT NULL DEFAULT '{}',
    time_limit_sec INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    score INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    report_json TEXT NOT NULL DEFAULT '{}',
    started_at TEXT NOT NULL,
    finished_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_mock_exams_child ON mock_exams(child_id, started_at);
  CREATE TABLE IF NOT EXISTS family_challenges (
    id TEXT PRIMARY KEY,
    parent_id TEXT NOT NULL,
    week_key TEXT NOT NULL,
    kind TEXT NOT NULL,
    library_id TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    settled_at TEXT,
    winner_ids_json TEXT NOT NULL DEFAULT '[]',
    UNIQUE(parent_id, week_key, kind, library_id)
  );
  CREATE TABLE IF NOT EXISTS challenge_entries (
    challenge_id TEXT NOT NULL,
    child_id TEXT NOT NULL,
    started_at TEXT NOT NULL,
    completed_at TEXT,
    score INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    points INTEGER NOT NULL DEFAULT 0,
    answers_json TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (challenge_id, child_id)
  );
`;

let schemaReady = false;
export function ensureLearningSchema() {
  if (schemaReady) return;
  const d = getDb();
  d.exec(LEARNING_DDL);
  // Active-time tracking for grade challenges: a student who leaves and
  // resumes hours later must not have the gap counted as solving time.
  const cols = d.prepare("PRAGMA table_info(challenge_entries)").all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === "active_sec")) d.exec("ALTER TABLE challenge_entries ADD COLUMN active_sec INTEGER NOT NULL DEFAULT 0");
  if (!cols.some((c) => c.name === "last_seen_at")) d.exec("ALTER TABLE challenge_entries ADD COLUMN last_seen_at TEXT");
  // Migration 2's column, re-checked here because mock_exams is created by
  // this lazy DDL — on a brand-new database the numbered migration may have
  // run before the table existed.
  const examCols = d.prepare("PRAGMA table_info(mock_exams)").all() as Array<{ name: string }>;
  if (!examCols.some((c) => c.name === "submission_key")) d.exec("ALTER TABLE mock_exams ADD COLUMN submission_key TEXT NOT NULL DEFAULT ''");
  schemaReady = true;
}

/** Accumulate active solving time since the last recorded action. */
function touchChallengeActivity(childId: string, challengeId: string): number {
  const d = db();
  const entry = d
    .prepare("SELECT active_sec, last_seen_at FROM challenge_entries WHERE challenge_id = ? AND child_id = ? AND completed_at IS NULL")
    .get(challengeId, childId) as { active_sec: number; last_seen_at: string | null } | undefined;
  if (!entry) return 0;
  const now = Date.now();
  const last = entry.last_seen_at ? Date.parse(entry.last_seen_at) : NaN;
  const delta = Number.isFinite(last) ? Math.min(1800, Math.max(0, Math.round((now - last) / 1000))) : 0;
  const active = Math.max(0, Number(entry.active_sec || 0)) + delta;
  d.prepare("UPDATE challenge_entries SET active_sec = ?, last_seen_at = ? WHERE challenge_id = ? AND child_id = ? AND completed_at IS NULL")
    .run(active, new Date(now).toISOString(), challengeId, childId);
  return active;
}
function db() {
  ensureLearningSchema();
  return getDb();
}

// ============================================================================ helpers

const DAY_MS = 24 * 60 * 60 * 1000;
const nowIso = () => new Date().toISOString();

export function parseOptions(json: string): string[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

export function shuffle<T>(list: T[], rand: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function seededRandom(seed: string): () => number {
  let h = crypto.createHash("sha256").update(seed).digest().readUInt32LE(0) || 1;
  return () => {
    h ^= h << 13;
    h >>>= 0;
    h ^= h >>> 17;
    h ^= h << 5;
    h >>>= 0;
    return h / 0x100000000;
  };
}

export interface FolderRow {
  id: string;
  parent_id: string | null;
  child_id: string;
  name: string;
  kind: string;
  subject_type: string;
  color: string;
  sort_order: number;
  created_at: string;
}

/**
 * All folders the child can see, minus «اختيار كتبي»-hidden ones (and
 * everything below them) and minus term-archived folders. This is the
 * single gate behind today's tasks, study plans, mistake notebook,
 * exams and daily review, so archived term-one content never leaks
 * into any of them after «بدء الترم الثاني».
 */
export function visibleFolders(childId: string): FolderRow[] {
  const owners = contentOwnerIdsForChild(childId);
  const rows = db()
    .prepare(
      `SELECT id, parent_id, child_id, name, kind, subject_type, color, sort_order, created_at FROM folders
       WHERE child_id IN (${owners.map(() => "?").join(",")}) ORDER BY sort_order ASC, created_at ASC`
    )
    .all(...owners) as unknown as FolderRow[];
  const hidden = new Set(
    (db().prepare("SELECT folder_id FROM child_hidden_folders WHERE child_id = ?").all(childId) as Array<{ folder_id: string }>).map(
      (r) => r.folder_id
    )
  );
  for (const id of archivedFolderIds(childId)) hidden.add(id);
  if (hidden.size === 0) return rows;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const isHidden = (f: FolderRow): boolean => {
    let cur: FolderRow | undefined = f;
    let guard = 0;
    while (cur && guard++ < 20) {
      if (hidden.has(cur.id)) return true;
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
    return false;
  };
  return rows.filter((r) => !isHidden(r));
}

export function descendantsOf(rootId: string, folders: FolderRow[]): string[] {
  const byParent = new Map<string, string[]>();
  for (const f of folders) {
    if (!f.parent_id) continue;
    const l = byParent.get(f.parent_id) || [];
    l.push(f.id);
    byParent.set(f.parent_id, l);
  }
  const out: string[] = [];
  const queue = [rootId];
  const seen = new Set<string>();
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    for (const c of byParent.get(id) || []) queue.push(c);
  }
  return out;
}

export function placeholders(n: number) {
  return Array.from({ length: n }, () => "?").join(",");
}

// ============================================================================ 1. spaced repetition for cards + questions

export type ReviewItemType = "card" | "question";

/**
 * One step on the unified ladder (see spaced-repetition.ts): a wrong answer
 * restarts the schedule and brings the item back tomorrow; correct answers
 * climb 3 days -> a week -> 14 -> 30 -> 60 -> 120. The old SM-2 ease column
 * is still maintained for compatibility but no longer drives the interval.
 * Stored due dates of existing rows are untouched until answered again.
 */
export function recordItemReview(
  childId: string,
  type: ReviewItemType,
  itemId: string,
  correct: boolean,
  source: string
): RecoveryAnswerResult {
  // استرجاع النقط: a wrong question carries pending points; answering it
  // correctly later returns exactly those points (see points-recovery.ts).
  const d = db();
  const row = d
    .prepare("SELECT ease, interval_days, reps, lapses FROM item_reviews WHERE child_id = ? AND item_type = ? AND item_id = ?")
    .get(childId, type, itemId) as { ease: number; interval_days: number; reps: number; lapses: number } | undefined;
  let ease = Number(row?.ease ?? 2.5);
  let interval = Number(row?.interval_days ?? 0);
  let reps = Number(row?.reps ?? 0);
  let lapses = Number(row?.lapses ?? 0);
  const now = Date.now();
  interval = nextIntervalDays(interval, correct);
  let due: number;
  if (correct) {
    reps += 1;
    ease = Math.min(3, ease + 0.05);
    due = now + interval * DAY_MS;
  } else {
    reps = 0;
    lapses += 1;
    ease = Math.max(1.3, ease - 0.2);
    // Tomorrow morning (Riyadh), whatever the source: a miss in a quiz, exam
    // or the daily review itself all come back in tomorrow's daily review.
    due = new Date(`${dayKey(now + DAY_MS)}T04:00:00+03:00`).getTime();
  }
  d.prepare(
    `INSERT INTO item_reviews (child_id, item_type, item_id, ease, interval_days, reps, lapses, due_at, last_result, last_source, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(child_id, item_type, item_id) DO UPDATE SET
       ease = excluded.ease, interval_days = excluded.interval_days, reps = excluded.reps, lapses = excluded.lapses,
       due_at = excluded.due_at, last_result = excluded.last_result, last_source = excluded.last_source, updated_at = excluded.updated_at`
  ).run(childId, type, itemId, ease, interval, reps, lapses, new Date(due).toISOString(), correct ? 1 : 0, source.slice(0, 20), new Date(now).toISOString());
  if (type === "question") {
    const mastered = recordMistakeNotebook(childId, itemId, correct);
    return recordRecoveryAnswer(childId, itemId, correct, source, { mastered });
  }
  return { recoveredPoints: 0, pendingPoints: 0 };
}

/**
 * دفتر الأخطاء: every question answer feeds the child's mistake notebook.
 * Wrong opens/reopens the entry; two correct answers in a row mark it
 * mastered. See nextMistakeState in eight-ideas-core.ts.
 */
/** Returns true when the entry is mastered after this answer. */
function recordMistakeNotebook(childId: string, questionId: string, correct: boolean): boolean {
  try {
    const d = getDb();
    d.exec(MISTAKE_NOTEBOOK_DDL);
    const row = d
      .prepare("SELECT status, wrong_count, correct_streak, folder_id FROM mistake_notebook WHERE child_id = ? AND question_id = ?")
      .get(childId, questionId) as
      | { status: string; wrong_count: number; correct_streak: number; folder_id: string }
      | undefined;
    const prev: MistakeState | null = row
      ? {
          status: row.status === "mastered" ? "mastered" : "open",
          wrongCount: Number(row.wrong_count || 0),
          correctStreak: Number(row.correct_streak || 0),
        }
      : null;
    const next = nextMistakeState(prev, correct);
    if (!next || next === prev) return prev?.status === "mastered";
    const folderRow = d.prepare("SELECT folder_id FROM questions WHERE id = ?").get(questionId) as
      | { folder_id: string }
      | undefined;
    const now = new Date().toISOString();
    d.prepare(
      `INSERT INTO mistake_notebook (child_id, question_id, folder_id, status, wrong_count, correct_streak, last_wrong_at, last_correct_at, mastered_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(child_id, question_id) DO UPDATE SET
         folder_id = excluded.folder_id, status = excluded.status,
         wrong_count = excluded.wrong_count, correct_streak = excluded.correct_streak,
         last_wrong_at = COALESCE(excluded.last_wrong_at, mistake_notebook.last_wrong_at),
         last_correct_at = COALESCE(excluded.last_correct_at, mistake_notebook.last_correct_at),
         mastered_at = excluded.mastered_at, updated_at = excluded.updated_at`
    ).run(
      childId,
      questionId,
      folderRow?.folder_id || row?.folder_id || "",
      next.status,
      next.wrongCount,
      next.correctStreak,
      correct ? null : now,
      correct ? now : null,
      next.status === "mastered" ? now : null,
      now
    );
    return next.status === "mastered";
  } catch {
    // The notebook must never break answering a question.
    return false;
  }
}

export interface ReviewWordItem {
  kind: "word";
  id: string;
  word: string;
  meaning_ar: string;
  emoji: string;
  options: string[];
  reason: "due" | "wrong" | "new";
}
export interface ReviewCardItem {
  kind: "card";
  id: string;
  front: string;
  back: string;
  hint: string;
  reason: "due" | "wrong" | "new";
  folder_name: string;
}
export interface ReviewQuestionItem {
  kind: "question";
  id: string;
  question_type: string;
  prompt: string;
  options: string[];
  correct_answer: string;
  explanation_ar: string;
  reason: "due" | "wrong" | "new";
  folder_name: string;
}
export interface ReviewTimesItem {
  kind: "times";
  /** "7x8" — the fact itself, same id shape the focus review uses. */
  id: string;
  a: number;
  b: number;
  options: number[];
  correct_answer: number;
  reason: "due" | "wrong" | "new";
  folder_name: string;
}
export type ReviewItem = ReviewWordItem | ReviewCardItem | ReviewQuestionItem | ReviewTimesItem;

export const DAILY_REVIEW_SIZE = 15;
const WORD_SHARE = 6;
const TIMES_SHARE = 4;

/** Numeric options for a due multiplication fact: answer + near-miss distractors. */
function timesFactOptions(a: number, b: number): number[] {
  const answer = a * b;
  const opts = [answer];
  for (const c of [answer + a, answer - a, answer + b, answer - b, a * (b + 1), (a + 1) * b, answer + 1]) {
    if (opts.length >= 4) break;
    if (c > 0 && !opts.includes(c)) opts.push(c);
  }
  return shuffle(opts);
}

interface QuestionRow {
  id: string;
  folder_id: string;
  question_type: string;
  prompt: string;
  options_json: string;
  correct_answer: string;
  explanation_ar: string;
}

function toQuestionItem(
  q: QuestionRow,
  reason: ReviewItem["reason"],
  names: Map<string, string>,
  distractorPool: readonly string[],
  seed: string
): ReviewQuestionItem | null {
  const choice = ensureChoiceQuestion(
    {
      id: q.id,
      question_type: q.question_type,
      prompt: q.prompt,
      options: parseOptions(q.options_json),
      correct_answer: q.correct_answer,
    },
    distractorPool,
    seed
  );
  // ensureChoiceQuestion returns null for corrupt stored questions
  // (correct answer missing from the options) — skip them.
  if (!choice) return null;
  return {
    kind: "question",
    id: q.id,
    question_type: choice.question_type,
    prompt: q.prompt,
    options: choice.options,
    correct_answer: q.correct_answer,
    explanation_ar: q.explanation_ar,
    reason,
    folder_name: names.get(q.folder_id) || "",
  };
}

function wordOptions(childId: string, wordId: string, meaning: string, folderIds: string[]): string[] {
  const pool = folderIds.length
    ? (db()
        .prepare(
          `SELECT DISTINCT meaning_ar FROM vocab_words WHERE folder_id IN (${placeholders(folderIds.length)}) AND id != ? AND meaning_ar != ? ORDER BY RANDOM() LIMIT 3`
        )
        .all(...folderIds, wordId, meaning) as Array<{ meaning_ar: string }>)
    : [];
  return shuffle([meaning, ...pool.map((r) => r.meaning_ar)]);
}

/**
 * Build today's mixed session: due words, due multiplication facts, due
 * cards/questions (what the child got wrong first), then a few new items.
 * Times facts show even for a child with no folders yet.
 */
export function buildDailyReview(childId: string, size = DAILY_REVIEW_SIZE): ReviewItem[] {
  const d = db();
  ensureTimesSchema();
  const folders = visibleFolders(childId);
  const folderIds = folders.map((f) => f.id);
  const names = new Map(folders.map((f) => [f.id, f.name]));
  const fp = placeholders(folderIds.length);
  const endToday = endOfTodayIso();
  const items: ReviewItem[] = [];
  // Anything already answered in today's review waits for its next date; new material only tops up today's budget.
  const doneToday = new Set(
    (d.prepare("SELECT DISTINCT item_type || ':' || item_id AS k FROM daily_review_log WHERE child_id = ? AND day = ?").all(childId, dayKey()) as Array<{ k: string }>).map(
      (r) => r.k
    )
  );
  const fresh = (kind: string, id: string) => !doneToday.has(`${kind}:${id}`);
  const seedRoom = () => Math.max(0, Math.min(size - items.length, size - doneToday.size - items.length));

  // Words: existing Leitner schedule in word_progress.
  const words = folderIds.length
    ? (d
        .prepare(
          `SELECT w.id, w.word, w.meaning_ar, w.emoji, w.folder_id, w.wrong_count, w.mastery_level FROM ${wordsWithProgressSql()} w
           WHERE w.folder_id IN (${fp}) AND w.next_review_at IS NOT NULL AND w.next_review_at <= ?
           ORDER BY w.mastery_level ASC, w.next_review_at ASC LIMIT ?`
        )
        .all(childId, ...folderIds, endToday, WORD_SHARE + doneToday.size) as Array<{
        id: string; word: string; meaning_ar: string; emoji: string; folder_id: string; wrong_count: number; mastery_level: number;
      }>)
    : [];
  // Words share today's budget (there can be hundreds due); scheduled card/question reviews below always show.
  for (const w of words.filter((x) => fresh("word", x.id)).slice(0, Math.min(WORD_SHARE, seedRoom()))) {
    items.push({
      kind: "word",
      id: w.id,
      word: w.word,
      meaning_ar: w.meaning_ar,
      emoji: w.emoji || "📝",
      options: wordOptions(childId, w.id, w.meaning_ar, [w.folder_id, ...folderIds.slice(0, 40)]),
      reason: w.mastery_level <= 1 && w.wrong_count > 0 ? "wrong" : "due",
    });
  }

  // Multiplication facts whose spaced review is due (tt_facts stages),
  // following the parent-chosen focus table like the times review does.
  const timesFocus = getTimesFocus(childId);
  const dueFacts = d
    .prepare(
      `SELECT a, b, review_stage FROM tt_facts
       WHERE child_id = ? AND review_stage > 0 AND next_review_at != '' AND next_review_at <= ?
       ${timesFocus ? "AND a = ?" : ""}
       ORDER BY review_stage ASC, next_review_at ASC LIMIT ?`
    )
    .all(childId, endToday, ...(timesFocus ? [timesFocus] : []), TIMES_SHARE + doneToday.size) as Array<{
    a: number; b: number; review_stage: number;
  }>;
  for (const f of dueFacts
    .filter((x) => fresh("times", `${x.a}x${x.b}`))
    .slice(0, Math.min(TIMES_SHARE, Math.max(0, size - items.length)))) {
    items.push({
      kind: "times",
      id: `${f.a}x${f.b}`,
      a: f.a,
      b: f.b,
      options: timesFactOptions(f.a, f.b),
      correct_answer: f.a * f.b,
      reason: f.review_stage <= 1 ? "wrong" : "due",
      folder_name: "جدول الضرب",
    });
  }

  // Cards + questions due in item_reviews (wrong ones first).
  const dueRows = d
    .prepare(
      `SELECT item_type, item_id, last_result FROM item_reviews WHERE child_id = ? AND due_at <= ?
       ORDER BY last_result ASC, due_at ASC LIMIT 60`
    )
    .all(childId, endToday) as Array<{ item_type: string; item_id: string; last_result: number }>;
  const qIds = dueRows.filter((r) => r.item_type === "question").map((r) => r.item_id);
  const cIds = dueRows.filter((r) => r.item_type === "card").map((r) => r.item_id);
  const reasonOf = new Map(dueRows.map((r) => [`${r.item_type}:${r.item_id}`, r.last_result ? "due" : "wrong"] as const));
  const qMap = new Map<string, QuestionRow>();
  if (qIds.length && folderIds.length) {
    for (const q of d
      .prepare(`SELECT id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar FROM questions WHERE id IN (${placeholders(qIds.length)}) AND folder_id IN (${fp})`)
      .all(...qIds, ...folderIds) as unknown as QuestionRow[])
      qMap.set(q.id, q);
  }
  let extraPool: string[] | null = null;
  const getDistractorPool = (baseRows: QuestionRow[]): string[] => {
    const base = baseRows.map((r) => r.correct_answer).filter(Boolean);
    if (!baseRows.some((r) => !isChoiceQuestionRow(r.question_type, parseOptions(r.options_json)))) {
      return base;
    }
    if (extraPool === null) {
      extraPool = folderIds.length
        ? (
            d
              .prepare(`SELECT correct_answer FROM questions WHERE folder_id IN (${fp}) AND correct_answer != '' LIMIT 60`)
              .all(...folderIds) as Array<{ correct_answer: string }>
          ).map((e) => e.correct_answer)
        : [];
    }
    return [...base, ...extraPool];
  };
  const duePool = getDistractorPool([...qMap.values()]);
  const reviewDay = dayKey();

  const cMap = new Map<string, { id: string; folder_id: string; front: string; back: string; hint: string }>();
  if (cIds.length && folderIds.length) {
    for (const c of d
      .prepare(`SELECT id, folder_id, front, back, hint FROM study_cards WHERE id IN (${placeholders(cIds.length)}) AND folder_id IN (${fp})`)
      .all(...cIds, ...folderIds) as Array<{ id: string; folder_id: string; front: string; back: string; hint: string }>)
      cMap.set(c.id, c);
  }
  for (const r of dueRows) {
    if (items.length >= size) break;
    if (!fresh(r.item_type, r.item_id)) continue;
    const reason = (reasonOf.get(`${r.item_type}:${r.item_id}`) || "due") as ReviewItem["reason"];
    if (r.item_type === "question" && qMap.has(r.item_id)) {
      const q = qMap.get(r.item_id)!;
      const item = toQuestionItem(q, reason, names, duePool, `${childId}:${reviewDay}:${q.id}`);
      if (item) items.push(item);
    }
    if (r.item_type === "card" && cMap.has(r.item_id)) {
      const c = cMap.get(r.item_id)!;
      items.push({ kind: "card", id: c.id, front: c.front, back: c.back, hint: c.hint, reason, folder_name: names.get(c.folder_id) || "" });
    }
  }

  // Cards the child marked "لسه" before this feature existed (card_progress, never scheduled).
  if (seedRoom() > 0 && folderIds.length) {
    const weakCards = d
      .prepare(
        `SELECT sc.id, sc.folder_id, sc.front, sc.back, sc.hint FROM card_progress cp JOIN study_cards sc ON sc.id = cp.card_id
         WHERE cp.child_id = ? AND cp.mastery_level <= 1 AND sc.folder_id IN (${fp})
           AND NOT EXISTS (SELECT 1 FROM item_reviews ir WHERE ir.child_id = cp.child_id AND ir.item_type = 'card' AND ir.item_id = cp.card_id)
         ORDER BY cp.updated_at DESC LIMIT ?`
      )
      .all(childId, ...folderIds, seedRoom() + doneToday.size) as Array<{ id: string; folder_id: string; front: string; back: string; hint: string }>;
    for (const c of weakCards.filter((x) => fresh("card", x.id)).slice(0, seedRoom()))
      items.push({ kind: "card", id: c.id, front: c.front, back: c.back, hint: c.hint, reason: "due", folder_name: names.get(c.folder_id) || "" });
  }

  // Fill with new questions from lessons the child studied in the last 3 weeks, so the queue grows from real work.
  if (seedRoom() > 0) {
    const recent = d
      .prepare(
        `SELECT DISTINCT folder_id FROM practice_sessions WHERE child_id = ? AND folder_id IS NOT NULL AND created_at >= ? ORDER BY created_at DESC LIMIT 12`
      )
      .all(childId, new Date(Date.now() - 21 * DAY_MS).toISOString()) as Array<{ folder_id: string }>;
    const studied = new Set<string>();
    for (const r of recent) if (names.has(r.folder_id)) for (const id of descendantsOf(r.folder_id, folders)) studied.add(id);
    const pool = studied.size ? [...studied] : [];
    if (pool.length) {
      const freshRows = d
        .prepare(
          `SELECT id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar FROM questions q
           WHERE folder_id IN (${placeholders(pool.length)})
             AND NOT EXISTS (SELECT 1 FROM item_reviews ir WHERE ir.child_id = ? AND ir.item_type = 'question' AND ir.item_id = q.id)
           ORDER BY RANDOM() LIMIT ?`
        )
        .all(...pool, childId, seedRoom()) as unknown as QuestionRow[];
      const freshPool = getDistractorPool(freshRows);
      for (const q of freshRows) {
        const item = toQuestionItem(q, "new", names, freshPool, `${childId}:${reviewDay}:${q.id}`);
        if (item) items.push(item);
      }
    }
  }

  // Interleave types so the session doesn't feel like three blocks.
  const byKind = {
    word: items.filter((i) => i.kind === "word"),
    card: items.filter((i) => i.kind === "card"),
    question: items.filter((i) => i.kind === "question"),
    times: items.filter((i) => i.kind === "times"),
  };
  const mixed: ReviewItem[] = [];
  while (mixed.length < Math.min(size, items.length)) {
    for (const k of ["question", "word", "times", "card"] as const) {
      const next = byKind[k].shift();
      if (next) mixed.push(next);
    }
  }
  return mixed.slice(0, size);
}

export interface SpacedReviewOutlook {
  /** Everything scheduled up to end of today (Riyadh), across words, cards/questions and times facts. */
  dueToday: number;
  /** Scheduled for tomorrow. */
  dueTomorrow: number;
  /** Scheduled after today and within the next 7 days (tomorrow included). */
  dueThisWeek: number;
  byKind: {
    words: { today: number; tomorrow: number; week: number };
    questions: { today: number; tomorrow: number; week: number };
    times: { today: number; tomorrow: number; week: number };
  };
}

/** How much spaced review is due today / tomorrow / this week, per kind. Read-only counts over the stored dates. */
export function getSpacedReviewOutlook(childId: string): SpacedReviewOutlook {
  const d = db();
  ensureTimesSchema();
  const endToday = endOfTodayIso();
  const endTomorrow = new Date(Date.parse(endToday) + DAY_MS).toISOString();
  const endWeek = new Date(Date.parse(endToday) + 7 * DAY_MS).toISOString();
  const count = (sql: string, ...args: string[]) =>
    Number((d.prepare(sql).get(childId, ...args) as { n: number }).n || 0);
  const buckets = (table: string, dateCol: string, extra = "") => ({
    today: count(`SELECT COUNT(*) AS n FROM ${table} WHERE child_id = ? ${extra} AND ${dateCol} IS NOT NULL AND ${dateCol} != '' AND ${dateCol} <= ?`, endToday),
    tomorrow: count(
      `SELECT COUNT(*) AS n FROM ${table} WHERE child_id = ? ${extra} AND ${dateCol} > ? AND ${dateCol} <= ?`,
      endToday,
      endTomorrow
    ),
    week: count(
      `SELECT COUNT(*) AS n FROM ${table} WHERE child_id = ? ${extra} AND ${dateCol} > ? AND ${dateCol} <= ?`,
      endToday,
      endWeek
    ),
  });
  const words = buckets("word_progress", "next_review_at");
  const questions = buckets("item_reviews", "due_at");
  const times = buckets("tt_facts", "next_review_at", "AND review_stage > 0");
  return {
    dueToday: words.today + questions.today + times.today,
    dueTomorrow: words.tomorrow + questions.tomorrow + times.tomorrow,
    dueThisWeek: words.week + questions.week + times.week,
    byKind: { words, questions, times },
  };
}

export function getDailyReviewSummary(childId: string) {
  const d = db();
  const items = buildDailyReview(childId);
  const today = dayKey();
  const done = d
    .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(correct),0) AS ok FROM daily_review_log WHERE child_id = ? AND day = ?")
    .get(childId, today) as { n: number; ok: number };
  const sessions = d
    .prepare("SELECT COUNT(*) AS n FROM practice_sessions WHERE child_id = ? AND mode = 'daily-review' AND created_at >= ?")
    .get(childId, new Date(`${today}T00:00:00+03:00`).toISOString()) as { n: number };
  const outlook = getSpacedReviewOutlook(childId);
  return {
    count: items.length,
    words: items.filter((i) => i.kind === "word").length,
    cards: items.filter((i) => i.kind === "card").length,
    questions: items.filter((i) => i.kind === "question").length,
    times: items.filter((i) => i.kind === "times").length,
    wrong: items.filter((i) => i.reason === "wrong").length,
    dueToday: outlook.dueToday,
    dueTomorrow: outlook.dueTomorrow,
    dueThisWeek: outlook.dueThisWeek,
    reviewedToday: Number(done.n || 0),
    correctToday: Number(done.ok || 0),
    finishedToday: Number(sessions.n || 0) > 0,
    minutes: Math.max(1, Math.round(items.length * 0.7)),
  };
}

function itemFolderId(type: "word" | "card" | "question", id: string): string | null {
  const table = type === "word" ? "vocab_words" : type === "card" ? "study_cards" : "questions";
  const row = db().prepare(`SELECT folder_id FROM ${table} WHERE id = ?`).get(id) as { folder_id: string } | undefined;
  return row?.folder_id || null;
}

/** True when the item sits in a folder this child may read. */
export function childCanSeeItem(childId: string, type: "word" | "card" | "question", id: string): boolean {
  const folderId = itemFolderId(type, id);
  if (!folderId) return false;
  const row = db().prepare("SELECT child_id FROM folders WHERE id = ?").get(folderId) as { child_id: string } | undefined;
  return Boolean(row && contentOwnerIdsForChild(childId).includes(row.child_id));
}

/**
 * One answer inside the daily review. Every kind advances on the same
 * 1/3/7/14/30 ladder through its own recorder: words via Leitner boxes,
 * cards/questions via item_reviews, times facts via tt_facts stages.
 * Returns false for an unparseable times fact id.
 */
export function recordDailyAnswer(
  childId: string,
  type: "word" | "card" | "question" | "times",
  id: string,
  correct: boolean
): boolean {
  if (type === "times") {
    const m = /^(\d{1,2})x(\d{1,2})$/.exec(id);
    if (!m) return false;
    const a = Number(m[1]);
    const b = Number(m[2]);
    const graded = gradeAnswers([{ a, b, given: correct ? a * b : null, ms: 3000 }], 1);
    if (!graded) return false;
    recordAnswers(childId, graded, { review: true });
  } else if (type === "word") {
    recordWordProgress(id, correct, "daily-review", childId);
    awardWordXp(childId, id, correct, "daily-review");
  } else {
    recordItemReview(childId, type, id, correct, "daily");
    if (type === "card") {
      const cur = getCardMastery(childId, id);
      setCardMastery(childId, id, correct ? Math.min(5, cur + 1) : Math.max(0, cur - 1));
    }
  }
  db()
    .prepare("INSERT INTO daily_review_log (child_id, day, item_type, item_id, correct, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(childId, dayKey(), type, id, correct ? 1 : 0, nowIso());
  return true;
}

export function finishDailyReview(childId: string, score: number, total: number, durationSec: number) {
  // Empty finish: no session, no XP, no stars.
  if (!(total > 0)) return { xp: 0, stars: 0, sessionXp: sessionXpStatus(childId) };
  const session = recordPracticeSession({
    folder_id: null,
    child_id: childId,
    mode: "daily-review",
    score,
    total,
    stars_earned:
      score <= 0 ? 0 : score / total >= 0.9 ? 15 : score / total >= 0.7 ? 10 : 6,
    duration_sec: durationSec,
  });
  const xp = awardSessionXp(childId, String(session.id), score, total);
  const days = db()
    .prepare("SELECT COUNT(DISTINCT substr(created_at,1,10)) AS n FROM practice_sessions WHERE child_id = ? AND mode = 'daily-review'")
    .get(childId) as { n: number };
  if (Number(days.n || 0) >= 7) grantBadge(childId, "daily_review_7");
  // No daily XP cap: a finished review always pays its full session XP.
  return { xp, stars: session.stars_earned, sessionXp: sessionXpStatus(childId) };
}

// ============================================================================ 2. mock exam

export interface ExamUnitOption {
  id: string;
  name: string;
  questions: number;
}
export interface ExamSubjectOption {
  id: string;
  name: string;
  subject_type: string;
  color: string;
  questions: number;
  units: ExamUnitOption[];
}

export function getExamOptions(childId: string): ExamSubjectOption[] {
  const d = db();
  const folders = visibleFolders(childId);
  const ids = folders.map((f) => f.id);
  if (!ids.length) return [];
  // Count only questions that can actually be shown (choice questions whose
  // correct answer is among the options); corrupt ones are skipped at
  // display/grading, so they must not inflate the available count.
  const counts = new Map<string, number>();
  for (const r of d
    .prepare(`SELECT folder_id, question_type, options_json, correct_answer FROM questions WHERE folder_id IN (${placeholders(ids.length)}) AND ${CHOICE_ONLY_SQL}`)
    .all(...ids) as Array<{ folder_id: string; question_type: string; options_json: string; correct_answer: string }>) {
    const opts = parseOptions(r.options_json);
    if (!isChoiceQuestionRow(r.question_type, opts)) continue;
    if (isCorruptChoiceQuestion({ question_type: r.question_type, options: opts, correct_answer: r.correct_answer })) continue;
    counts.set(r.folder_id, (counts.get(r.folder_id) || 0) + 1);
  }
  const total = (root: string) => descendantsOf(root, folders).reduce((s, id) => s + (counts.get(id) || 0), 0);
  const out: ExamSubjectOption[] = [];
  for (const s of folders.filter((f) => f.kind === "subject")) {
    const units = folders
      .filter((f) => f.parent_id === s.id && f.kind === "unit")
      .map((u) => ({ id: u.id, name: u.name, questions: total(u.id) }))
      .filter((u) => u.questions > 0);
    const n = total(s.id);
    if (n >= 5) out.push({ id: s.id, name: s.name, subject_type: s.subject_type, color: s.color, questions: n, units });
  }
  return out;
}

export interface PublicExamQuestion {
  id: string;
  question_type: string;
  prompt: string;
  options: string[];
  unit_id: string;
}

interface ExamRow {
  id: string;
  child_id: string;
  subject_folder_id: string;
  title: string;
  unit_ids_json: string;
  question_ids_json: string;
  answers_json: string;
  time_limit_sec: number;
  status: string;
  score: number;
  total: number;
  duration_sec: number;
  report_json: string;
  started_at: string;
  finished_at: string | null;
}

export const EXAM_SECONDS_PER_QUESTION = 60;

/** Grade-based defaults (question count + time per question) for this child. */
export function mockExamDefaultsForChild(childId: string): MockExamDefaults & { gradeLevel: string } {
  const gradeLevel = getChildById(childId)?.grade_level || "";
  return { ...mockExamDefaultsForGrade(gradeLevel), gradeLevel };
}

/** Create a timed exam with questions spread evenly over the chosen units (round-robin, shuffled). */
export function createMockExam(childId: string, subjectId: string, unitIds: string[], count: number, secondsPerQuestion?: number) {
  const d = db();
  const folders = visibleFolders(childId);
  const subject = folders.find((f) => f.id === subjectId && f.kind === "subject");
  if (!subject) return { error: "المادة مش موجودة" as const };
  const allUnits = folders.filter((f) => f.parent_id === subject.id && f.kind === "unit");
  const chosen = unitIds.length ? allUnits.filter((u) => unitIds.includes(u.id)) : allUnits;
  const buckets: Array<{ unit: FolderRow; ids: string[] }> = [];
  for (const u of chosen) {
    const fids = descendantsOf(u.id, folders);
    const ids = (d
      .prepare(`SELECT id, question_type, options_json, correct_answer FROM questions WHERE folder_id IN (${placeholders(fids.length)}) AND ${CHOICE_ONLY_SQL}`)
      .all(...fids) as Array<{ id: string; question_type: string; options_json: string; correct_answer: string }>)
      .filter((r) => isChoiceQuestionRow(r.question_type, parseOptions(r.options_json)) && !isCorruptChoiceQuestion({ question_type: r.question_type, options: parseOptions(r.options_json), correct_answer: r.correct_answer }))
      .map((r) => r.id);
    if (ids.length) buckets.push({ unit: u, ids: shuffle(ids) });
  }
  // Questions sitting directly on the subject folder (no unit) count as one "general" bucket when no unit filter is set.
  if (!unitIds.length) {
    const direct = (d
      .prepare(`SELECT id, question_type, options_json, correct_answer FROM questions WHERE folder_id = ? AND ${CHOICE_ONLY_SQL}`)
      .all(subject.id) as Array<{ id: string; question_type: string; options_json: string; correct_answer: string }>)
      .filter((r) => isChoiceQuestionRow(r.question_type, parseOptions(r.options_json)) && !isCorruptChoiceQuestion({ question_type: r.question_type, options: parseOptions(r.options_json), correct_answer: r.correct_answer }))
      .map((r) => r.id);
    if (direct.length) buckets.push({ unit: { ...subject, name: "عام" }, ids: shuffle(direct) });
  }
  if (!buckets.length) return { error: "مفيش أسئلة في الوحدات دي" as const };
  const want = Math.max(5, Math.min(40, Math.round(count) || 10));
  const picked: Array<{ id: string; unit: string }> = [];
  let progress = true;
  while (picked.length < want && progress) {
    progress = false;
    for (const b of buckets) {
      const id = b.ids.shift();
      if (id && picked.length < want) {
        picked.push({ id, unit: b.unit.id });
        progress = true;
      }
    }
  }
  const order = shuffle(picked);
  const id = `exam-${crypto.randomUUID().slice(0, 12)}`;
  const title =
    chosen.length === allUnits.length || !unitIds.length
      ? `${subject.name}: امتحان شامل`
      : `${subject.name}: ${chosen.length === 1 ? chosen[0].name : `${chosen.length} وحدات`}`;
  d.prepare(
    `INSERT INTO mock_exams (id, child_id, subject_folder_id, title, unit_ids_json, question_ids_json, time_limit_sec, status, total, started_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
  ).run(
    id,
    childId,
    subject.id,
    title.slice(0, 160),
    JSON.stringify(buckets.map((b) => ({ id: b.unit.id, name: b.unit.name }))),
    JSON.stringify(order),
    order.length * clampSecondsPerQuestion(secondsPerQuestion, EXAM_SECONDS_PER_QUESTION),
    order.length,
    nowIso()
  );
  return { id };
}

/** Saved answers map from answers_json ({} when absent/corrupt). */
function parseSavedAnswers(json: string | null | undefined): Record<string, string> {
  try {
    const v = JSON.parse(json || "{}") as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Record<string, string> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (typeof val === "string" && val !== "") out[k] = val.slice(0, 300);
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Merge a submit/save payload with answers already saved on the server.
 * Answers lock on first selection in the UI (battle feedback follows), so a
 * saved answer always wins; the payload only fills gaps. An empty payload
 * therefore never erases saved work.
 */
function mergeSavedAnswers(saved: Record<string, string>, raw: unknown, allowed?: Set<string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === "string" && v !== "" && (!allowed || allowed.has(k))) out[k] = v.slice(0, 300);
    }
  }
  for (const [k, v] of Object.entries(saved)) {
    if (!allowed || allowed.has(k)) out[k] = v;
  }
  return out;
}

function loadExam(childId: string, examId: string): ExamRow | null {
  const row = db().prepare("SELECT * FROM mock_exams WHERE id = ? AND child_id = ?").get(examId, childId) as unknown as ExamRow | undefined;
  return row || null;
}

export function getMockExam(childId: string, examId: string) {
  const exam = loadExam(childId, examId);
  if (!exam) return null;
  const order = JSON.parse(exam.question_ids_json) as Array<{ id: string; unit: string }>;
  const units = JSON.parse(exam.unit_ids_json) as Array<{ id: string; name: string }>;
  const base = {
    id: exam.id,
    title: exam.title,
    status: exam.status,
    total: exam.total,
    time_limit_sec: exam.time_limit_sec,
    started_at: exam.started_at,
    finished_at: exam.finished_at,
    units,
  };
  if (exam.status === "done") {
    const report = JSON.parse(exam.report_json) as ExamReport;
    // Exams finished before the full per-question review existed only stored
    // the wrong answers; rebuild the review from the saved answers so old
    // results review exactly like new ones. Read-only: nothing is rewritten.
    if (!Array.isArray(report.review)) report.review = buildStoredExamReview(exam, order, units);
    return { ...base, score: exam.score, duration_sec: exam.duration_sec, report };
  }
  const ids = order.map((o) => o.id);
  const rows = ids.length
    ? (db().prepare(`SELECT id, question_type, prompt, options_json, correct_answer FROM questions WHERE id IN (${placeholders(ids.length)})`).all(...ids) as Array<{
        id: string; question_type: string; prompt: string; options_json: string; correct_answer: string;
      }>)
    : [];
  const map = new Map(rows.map((r) => [r.id, r]));
  const needsSynthesis = rows.some((r) => !isChoiceQuestionRow(r.question_type, parseOptions(r.options_json)));
  let pool = rows.map((r) => r.correct_answer);
  if (needsSynthesis) {
    const extra = (db()
      .prepare("SELECT correct_answer FROM questions WHERE folder_id IN (SELECT id FROM folders WHERE parent_id = ? OR id = ?) LIMIT 80")
      .all(exam.subject_folder_id, exam.subject_folder_id) as Array<{ correct_answer: string }>)
      .map((r) => r.correct_answer);
    pool = [...pool, ...extra];
  }
  const questions: PublicExamQuestion[] = order
    .filter((o) => map.has(o.id))
    .flatMap((o) => {
      const r = map.get(o.id)!;
      const choice = ensureChoiceQuestion(
        {
          id: r.id,
          question_type: r.question_type,
          prompt: r.prompt,
          options: parseOptions(r.options_json),
          correct_answer: r.correct_answer,
        },
        pool,
        exam.id + r.id
      );
      // ensureChoiceQuestion returns null for corrupt stored questions
      // (correct answer missing from the options) — skip them.
      if (!choice) return [];
      return [
        {
          id: r.id,
          question_type: choice.question_type,
          prompt: r.prompt,
          options: choice.options,
          unit_id: o.unit,
        },
      ];
    });
  // Total counts only the questions actually shown (corrupt ones are skipped).
  // answers: what is already saved on the server, so reopening the exam
  // (mock or simulator) restores the child's work instead of a blank sheet.
  const saved = parseSavedAnswers(exam.answers_json);
  const shown = new Set(questions.map((q) => q.id));
  const answers = Object.fromEntries(Object.entries(saved).filter(([k]) => shown.has(k)));
  return { ...base, total: questions.length, questions, answers, seconds_left: mockExamSecondsLeft(exam.started_at, exam.time_limit_sec) };
}

export interface ExamReviewItem {
  id: string;
  prompt: string;
  given: string;
  correct_answer: string;
  explanation_ar: string;
  unit_name: string;
  correct: boolean;
}

export interface ExamReport {
  units: Array<{ id: string; name: string; correct: number; total: number; pct: number; weak: boolean }>;
  weakUnits: Array<{ id: string; name: string; pct: number }>;
  wrong: Array<{ id: string; prompt: string; given: string; correct_answer: string; explanation_ar: string; unit_name: string }>;
  /** Every graded question in exam order (correct and wrong) for the review. */
  review: ExamReviewItem[];
  pct: number;
  timedOut: boolean;
  xp: number;
}

/** Rebuild the per-question review of a finished exam from its saved answers. */
function buildStoredExamReview(
  exam: ExamRow,
  order: Array<{ id: string; unit: string }>,
  units: Array<{ id: string; name: string }>
): ExamReviewItem[] {
  let answers: Record<string, string> = {};
  try {
    const parsed = JSON.parse(exam.answers_json) as unknown;
    if (parsed && typeof parsed === "object") answers = parsed as Record<string, string>;
  } catch {
    answers = {};
  }
  const unitName = new Map(units.map((u) => [u.id, u.name]));
  const ids = order.map((o) => o.id);
  const rows = ids.length
    ? (db().prepare(`SELECT id, question_type, options_json, prompt, correct_answer, explanation_ar FROM questions WHERE id IN (${placeholders(ids.length)})`).all(...ids) as Array<{
        id: string; question_type: string; options_json: string; prompt: string; correct_answer: string; explanation_ar: string;
      }>)
    : [];
  const map = new Map(rows.map((r) => [r.id, r]));
  const review: ExamReviewItem[] = [];
  for (const o of order) {
    const q = map.get(o.id);
    if (!q) continue;
    if (isCorruptChoiceQuestion({ question_type: q.question_type, options: parseOptions(q.options_json), correct_answer: q.correct_answer })) continue;
    const given = typeof answers[o.id] === "string" ? answers[o.id] : "";
    review.push({
      id: q.id,
      prompt: q.prompt,
      given,
      correct_answer: q.correct_answer,
      explanation_ar: q.explanation_ar,
      unit_name: unitName.get(o.unit) || "",
      correct: given !== "" && normalizeAnswer(given) === normalizeAnswer(q.correct_answer),
    });
  }
  return review;
}

export function submitMockExam(childId: string, examId: string, answersRaw: unknown) {
  const d = db();
  const exam = loadExam(childId, examId);
  if (!exam) return { error: "الامتحان مش موجود" as const };
  if (exam.status === "done") return { exam: getMockExam(childId, examId) };
  const order = JSON.parse(exam.question_ids_json) as Array<{ id: string; unit: string }>;
  // Grade the union of server-saved answers and the payload (saved wins);
  // a {} payload after a close/timeout must not zero the exam.
  const answers = mergeSavedAnswers(parseSavedAnswers(exam.answers_json), answersRaw, new Set(order.map((o) => o.id)));
  const units = JSON.parse(exam.unit_ids_json) as Array<{ id: string; name: string }>;
  const unitName = new Map(units.map((u) => [u.id, u.name]));
  const ids = order.map((o) => o.id);
  const rows = ids.length
    ? (d.prepare(`SELECT id, question_type, options_json, prompt, correct_answer, explanation_ar FROM questions WHERE id IN (${placeholders(ids.length)})`).all(...ids) as Array<{
        id: string; question_type: string; options_json: string; prompt: string; correct_answer: string; explanation_ar: string;
      }>)
    : [];
  const map = new Map(rows.map((r) => [r.id, r]));
  const perUnit = new Map<string, { correct: number; total: number }>();
  const wrong: ExamReport["wrong"] = [];
  const review: ExamReviewItem[] = [];
  let score = 0;
  let total = 0;
  for (const o of order) {
    const q = map.get(o.id);
    if (!q) continue; // question removed (quarantined) since the exam started
    if (
      isCorruptChoiceQuestion({
        question_type: q.question_type,
        options: parseOptions(q.options_json),
        correct_answer: q.correct_answer,
      })
    ) {
      // Skipped at display (getMockExam) too — never count it in the total.
      console.warn(`[learning] skipping corrupt question ${q.id} at grading`);
      continue;
    }
    const given = answers[o.id] || "";
    const answered = given.trim() !== "";
    const ok = answered && normalizeAnswer(given) === normalizeAnswer(q.correct_answer);
    review.push({ id: q.id, prompt: q.prompt, given, correct_answer: q.correct_answer, explanation_ar: q.explanation_ar, unit_name: unitName.get(o.unit) || "", correct: ok });
    // Only answers actually given count: an unanswered question is not a
    // wrong answer, never enters the mistake notebook, and an empty
    // submit creates no session / XP / stars at all.
    if (!answered) continue;
    total++;
    if (ok) score++;
    const u = perUnit.get(o.unit) || { correct: 0, total: 0 };
    u.total++;
    if (ok) u.correct++;
    perUnit.set(o.unit, u);
    if (!ok) wrong.push({ id: q.id, prompt: q.prompt, given, correct_answer: q.correct_answer, explanation_ar: q.explanation_ar, unit_name: unitName.get(o.unit) || "" });
    recordItemReview(childId, "question", q.id, ok, "exam");
  }
  const unitRows = units
    .filter((u) => perUnit.has(u.id))
    .map((u) => {
      const s = perUnit.get(u.id)!;
      const pct = Math.round((s.correct / Math.max(1, s.total)) * 100);
      return { id: u.id, name: u.name, correct: s.correct, total: s.total, pct, weak: pct < 70 };
    });
  const duration = Math.max(1, Math.round((Date.now() - new Date(exam.started_at).getTime()) / 1000));
  const pct = total > 0 ? Math.round((score / total) * 100) : 0;
  let xp = 0;
  if (total > 0) {
    const session = recordPracticeSession({
      folder_id: exam.subject_folder_id,
      child_id: childId,
      mode: "mock-exam",
      score,
      total,
      stars_earned: score <= 0 ? 0 : pct >= 90 ? 15 : pct >= 70 ? 10 : pct >= 40 ? 6 : 3,
      duration_sec: Math.min(duration, exam.time_limit_sec + 120),
    });
    xp =
      awardSessionXp(childId, String(session.id), score, total, `exam:${exam.id}`) +
      awardActivityXp(childId, "exam", Math.round(score * 2), exam.id, 120);
  }
  if (total >= 10 && pct >= 90) grantBadge(childId, "exam_ace");
  const report: ExamReport = {
    units: unitRows,
    weakUnits: unitRows.filter((u) => u.weak).map((u) => ({ id: u.id, name: u.name, pct: u.pct })),
    wrong,
    review,
    pct,
    timedOut: duration > exam.time_limit_sec + 5,
    xp,
  };
  d.prepare(
    `UPDATE mock_exams SET status = 'done', answers_json = ?, score = ?, total = ?, duration_sec = ?, report_json = ?, finished_at = ? WHERE id = ? AND status = 'active'`
  ).run(JSON.stringify(answers), score, total, Math.min(duration, exam.time_limit_sec + 120), JSON.stringify(report), nowIso(), exam.id);
  return { exam: getMockExam(childId, examId) };
}

/** Save answers-so-far on the server (fill gaps only; saved answers lock). */
export function saveMockExamAnswers(childId: string, examId: string, answersRaw: unknown) {
  const exam = loadExam(childId, examId);
  if (!exam) return { error: "الامتحان مش موجود" as const };
  if (exam.status !== "active") return { ok: true as const, answers: parseSavedAnswers(exam.answers_json) };
  const order = JSON.parse(exam.question_ids_json) as Array<{ id: string; unit: string }>;
  const merged = mergeSavedAnswers(parseSavedAnswers(exam.answers_json), answersRaw, new Set(order.map((o) => o.id)));
  db().prepare("UPDATE mock_exams SET answers_json = ? WHERE id = ? AND status = 'active'").run(JSON.stringify(merged), examId);
  return { ok: true as const, answers: merged };
}

/** تقييم إجابة سؤال واحد في الامتحان المحاكي/التجريبي دون كشف الإجابة الصحيحة. */
export function checkMockExamAnswer(
  childId: string,
  examId: string,
  questionId: string,
  answer: string
) {
  const exam = loadExam(childId, examId);
  if (!exam || exam.status !== "active") {
    return { ok: false as const, error: "الامتحان مش شغال دلوقتي" };
  }
  const order = JSON.parse(exam.question_ids_json) as Array<{ id: string; unit: string }>;
  if (!order.some((o) => o.id === questionId)) {
    return { ok: false as const, error: "السؤال مش في الامتحان ده" };
  }
  const row = db()
    .prepare("SELECT correct_answer FROM questions WHERE id = ?")
    .get(questionId) as { correct_answer: string } | undefined;
  if (!row) return { ok: false as const, error: "السؤال مش موجود" };
  const given = String(answer || "").trim().slice(0, 300);
  // Persist this answer immediately (first answer locks), so closing the
  // page or the timer expiring can never lose it.
  const saved = parseSavedAnswers(exam.answers_json);
  const locked = saved[questionId];
  if (given !== "" && !locked) {
    saved[questionId] = given;
    db().prepare("UPDATE mock_exams SET answers_json = ? WHERE id = ? AND status = 'active'").run(JSON.stringify(saved), examId);
  }
  return {
    ok: true as const,
    correct: given !== "" && normalizeAnswer(given) === normalizeAnswer(row.correct_answer),
  };
}

export interface MockExamSummaryRow {
  id: string;
  title: string;
  subject_name: string;
  status: string;
  score: number;
  total: number;
  pct: number;
  time_limit_sec: number;
  duration_sec: number;
  started_at: string;
  finished_at: string | null;
}

export function listMockExams(childId: string, limit = 10): MockExamSummaryRow[] {
  return (db()
    .prepare(
      `SELECT m.id, m.title, COALESCE(f.name, '') AS subject_name, m.status, m.score, m.total,
              m.time_limit_sec, m.duration_sec, m.started_at, m.finished_at
       FROM mock_exams m LEFT JOIN folders f ON f.id = m.subject_folder_id
       WHERE m.child_id = ? ORDER BY m.started_at DESC LIMIT ?`
    )
    .all(childId, limit) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    subject_name: String(r.subject_name || ""),
    status: String(r.status),
    score: Number(r.score || 0),
    total: Number(r.total || 0),
    pct: Number(r.total) ? Math.round((Number(r.score) / Number(r.total)) * 100) : 0,
    time_limit_sec: Number(r.time_limit_sec || 0),
    duration_sec: Number(r.duration_sec || 0),
    started_at: String(r.started_at),
    finished_at: r.finished_at ? String(r.finished_at) : null,
  }));
}

export interface ParentMockExamChild {
  child: { id: string; name: string; avatar: string; gradeLevel: string };
  exams: MockExamSummaryRow[];
}

/**
 * Recent mock exams grouped per child, for the parent dashboard.
 * Scoped strictly to the parent's own children — another family's
 * results can never appear here.
 */
export function listParentMockExams(parentId: string, perChild = 5): ParentMockExamChild[] {
  const kids = db()
    .prepare("SELECT id, name, avatar, grade_level FROM children WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC")
    .all(parentId) as Array<{ id: string; name: string; avatar: string; grade_level: string }>;
  return kids.map((k) => ({
    child: { id: k.id, name: k.name, avatar: k.avatar || "", gradeLevel: k.grade_level || "" },
    exams: listMockExams(k.id, Math.max(1, Math.min(20, perChild))),
  }));
}

/** Review session made of one exam's wrong answers ("راجع الأسئلة اللي غلطت فيها"). */
export function buildExamReview(childId: string, examId: string): ReviewItem[] {
  const exam = loadExam(childId, examId);
  if (!exam || exam.status !== "done") return [];
  const report = JSON.parse(exam.report_json) as ExamReport;
  const ids = (report.wrong || []).map((w) => w.id).slice(0, 30);
  if (!ids.length) return [];
  const units = new Map((JSON.parse(exam.unit_ids_json) as Array<{ id: string; name: string }>).map((u) => [u.id, u.name]));
  const rows = db()
    .prepare(`SELECT id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar FROM questions WHERE id IN (${placeholders(ids.length)})`)
    .all(...ids) as unknown as QuestionRow[];
  const order = JSON.parse(exam.question_ids_json) as Array<{ id: string; unit: string }>;
  const unitOf = new Map(order.map((o) => [o.id, units.get(o.unit) || ""]));
  const pool = rows.map((r) => r.correct_answer).filter(Boolean);
  if (rows.some((r) => !isChoiceQuestionRow(r.question_type, parseOptions(r.options_json))) && exam.subject_folder_id) {
    const extra = db()
      .prepare("SELECT correct_answer FROM questions WHERE folder_id IN (SELECT id FROM folders WHERE parent_id = ? OR id = ?) AND correct_answer != '' LIMIT 60")
      .all(exam.subject_folder_id, exam.subject_folder_id) as Array<{ correct_answer: string }>;
    for (const e of extra) pool.push(e.correct_answer);
  }
  return rows.flatMap((q) => {
    const item = toQuestionItem(q, "wrong", new Map(), pool, `${examId}:${q.id}`);
    if (!item) return [];
    return [{ ...item, folder_name: unitOf.get(q.id) || "" }];
  });
}

// ============================================================================ 3. sibling challenges

/** Weeks start on Saturday (Egyptian school week), Riyadh time. */
export function weekKey(ms = Date.now()): string {
  const today = dayKey(ms);
  const dow = new Date(`${today}T12:00:00+03:00`).getUTCDay(); // 0 Sun … 6 Sat
  const back = (dow + 1) % 7; // days since Saturday
  return dayKey(new Date(`${today}T12:00:00+03:00`).getTime() - back * DAY_MS);
}
export function weekEndsAt(key: string): string {
  return new Date(new Date(`${key}T00:00:00+03:00`).getTime() + 7 * DAY_MS).toISOString();
}

/**
 * Daily sibling challenges, Saturday..Thursday (Riyadh). Friday is a
 * holiday: no new challenge is created and none can be started/submitted.
 * Returns today's challenge day key, or null on Friday.
 * The day key is stored in the existing week_key column (no schema
 * change): legacy weekly rows keep their Saturday week_key, so their
 * entries/points stay in the family leaderboard untouched.
 */
export function challengeDayKey(ms = Date.now()): string | null {
  const today = dayKey(ms);
  const dow = new Date(`${today}T12:00:00+03:00`).getUTCDay(); // 0 Sun … 5 Fri … 6 Sat
  return dow === 5 ? null : today;
}

/** Next day that gets a fresh challenge (skips Friday). */
export function nextChallengeDayKey(ms = Date.now()): string {
  for (let i = 1; i <= 7; i++) {
    const key = challengeDayKey(ms + i * DAY_MS);
    if (key) return key;
  }
  return dayKey(ms + DAY_MS);
}

export function challengeDayEndsAt(day: string): string {
  return new Date(new Date(`${day}T00:00:00+03:00`).getTime() + DAY_MS).toISOString();
}

const GRADE_CHALLENGE_SIZE = 10;
const TIMES_CHALLENGE_SIZE = 30;
export const TIMES_CHALLENGE_SECONDS = 90;

interface ChallengeRow {
  id: string;
  parent_id: string;
  week_key: string;
  kind: "grade" | "times";
  library_id: string;
  title: string;
  payload_json: string;
  created_at: string;
  settled_at: string | null;
  winner_ids_json: string;
}

interface FamilyKid {
  id: string;
  name: string;
  avatar: string;
  color: string;
  grade_level: string;
  daily_goal_questions: number | null;
  lib: string | null;
}

function familyOf(childId: string): { parentId: string; kids: FamilyKid[] } | null {
  const child = getChildById(childId);
  if (!child?.parent_id) return null;
  const kids = (db()
    .prepare("SELECT id, name, avatar, color, grade_level, daily_goal_questions FROM children WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC")
    .all(child.parent_id) as Array<Omit<FamilyKid, "lib">>).map((k) => ({ ...k, lib: libraryIdForChild(k.id) }));
  return { parentId: child.parent_id, kids };
}

function gradeLabel(kids: FamilyKid[], lib: string): string {
  return kids.find((k) => k.lib === lib)?.grade_level || "";
}

/** Create today's challenges for the family if missing (idempotent: UNIQUE per family/day/kind/library). */
function ensureDayChallenges(parentId: string, kids: FamilyKid[], week: string) {
  const d = db();
  const insert = d.prepare(
    `INSERT OR IGNORE INTO family_challenges (id, parent_id, week_key, kind, library_id, title, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const libs = new Map<string, number>();
  for (const k of kids) if (k.lib) libs.set(k.lib, (libs.get(k.lib) || 0) + 1);
  for (const [lib, n] of libs) {
    if (n < 2) continue;
    const exists = d.prepare("SELECT 1 FROM family_challenges WHERE parent_id = ? AND week_key = ? AND kind = 'grade' AND library_id = ?").get(parentId, week, lib);
    if (exists) continue;
    const ids = (d
      .prepare(
        `SELECT q.id FROM questions q JOIN folders f ON f.id = q.folder_id
         WHERE f.child_id = ? AND q.question_type IN ('mcq','true_false') ORDER BY q.id`
      )
      .all(lib) as Array<{ id: string }>).map((r) => r.id);
    if (ids.length < GRADE_CHALLENGE_SIZE) continue;
    const picked = shuffle(ids, seededRandom(`${parentId}|${week}|${lib}`)).slice(0, GRADE_CHALLENGE_SIZE);
    insert.run(
      `chl-${crypto.randomUUID().slice(0, 12)}`, parentId, week, "grade", lib,
      `تحدي اليوم ${gradeLabel(kids, lib)}`.trim(), JSON.stringify({ question_ids: picked }), nowIso()
    );
  }
  if (kids.some((k) => isTimesTablesGrade(k.grade_level))) {
    const rand = seededRandom(`${parentId}|${week}|times`);
    const facts: Array<{ a: number; b: number }> = [];
    while (facts.length < TIMES_CHALLENGE_SIZE) {
      const a = 2 + Math.floor(rand() * 11);
      const b = 2 + Math.floor(rand() * 11);
      if (facts.length && facts[facts.length - 1].a === a && facts[facts.length - 1].b === b) continue;
      facts.push({ a, b });
    }
    insert.run(
      `chl-${crypto.randomUUID().slice(0, 12)}`, parentId, week, "times", "",
      "تحدي اليوم: جدول الضرب", JSON.stringify({ facts, seconds: TIMES_CHALLENGE_SECONDS }), nowIso()
    );
  }
}

function eligible(ch: ChallengeRow, kid: FamilyKid): boolean {
  return ch.kind === "grade" ? kid.lib === ch.library_id : isTimesTablesGrade(kid.grade_level);
}

/** Close finished days (and any legacy weekly challenge): top score (ties share) wins a badge + 25 XP. Needs at least two players. */
function settlePastChallenges(parentId: string, currentDay: string) {
  const d = db();
  const open = d
    .prepare("SELECT * FROM family_challenges WHERE parent_id = ? AND week_key < ? AND settled_at IS NULL")
    .all(parentId, currentDay) as unknown as ChallengeRow[];
  for (const ch of open) {
    const entries = d
      .prepare("SELECT child_id, points, duration_sec FROM challenge_entries WHERE challenge_id = ? AND completed_at IS NOT NULL")
      .all(ch.id) as Array<{ child_id: string; points: number; duration_sec: number }>;
    let winners: string[] = [];
    if (entries.length >= 2) {
      const best = Math.max(...entries.map((e) => e.points));
      if (best > 0) winners = entries.filter((e) => e.points === best).map((e) => e.child_id);
    }
    for (const w of winners) {
      grantBadge(w, "challenge_winner");
      awardActivityXp(w, "challenge_win", 25, ch.id, 100);
    }
    d.prepare("UPDATE family_challenges SET settled_at = ?, winner_ids_json = ? WHERE id = ?").run(nowIso(), JSON.stringify(winners), ch.id);
  }
}

export function getChallengesHub(childId: string) {
  const fam = familyOf(childId);
  if (!fam) return null;
  const d = db();
  const today = dayKey();
  const week = weekKey();
  const day = challengeDayKey(); // null on Friday (holiday, no new challenge)
  settlePastChallenges(fam.parentId, today);
  if (day) ensureDayChallenges(fam.parentId, fam.kids, day);
  const me = fam.kids.find((k) => k.id === childId)!;
  const rows = day
    ? (d
        .prepare("SELECT * FROM family_challenges WHERE parent_id = ? AND week_key = ? ORDER BY kind ASC")
        .all(fam.parentId, day) as unknown as ChallengeRow[])
    : [];
  const entryStmt = d.prepare("SELECT child_id, score, total, points, duration_sec, completed_at FROM challenge_entries WHERE challenge_id = ?");
  const pub = (k: FamilyKid) => ({ id: k.id, name: k.name, avatar: k.avatar, color: k.color });
  const challenges = rows.map((ch) => {
    const entries = entryStmt.all(ch.id) as Array<{ child_id: string; score: number; total: number; points: number; duration_sec: number; completed_at: string | null }>;
    const players = fam.kids.filter((k) => eligible(ch, k));
    const board = players
      .map((k) => {
        const e = entries.find((x) => x.child_id === k.id && x.completed_at);
        return { ...pub(k), done: Boolean(e), score: e?.score || 0, total: e?.total || 0, points: e?.points || 0, duration_sec: e?.duration_sec || 0 };
      })
      .sort((a, b) => Number(b.done) - Number(a.done) || b.points - a.points || a.duration_sec - b.duration_sec);
    const mine = entries.find((e) => e.child_id === childId);
    return {
      id: ch.id,
      kind: ch.kind,
      title: ch.title,
      eligible: eligible(ch, me),
      my_status: mine?.completed_at ? "done" : mine ? "started" : "new",
      size: ch.kind === "grade" ? GRADE_CHALLENGE_SIZE : TIMES_CHALLENGE_SIZE,
      seconds: ch.kind === "times" ? TIMES_CHALLENGE_SECONDS : 0,
      board,
    };
  });
  // Family leaderboard: points this week, all-time points and weekly wins.
  const allRows = d.prepare("SELECT id, week_key, winner_ids_json FROM family_challenges WHERE parent_id = ?").all(fam.parentId) as Array<{
    id: string; week_key: string; winner_ids_json: string;
  }>;
  const ids = allRows.map((r) => r.id);
  const entries = ids.length
    ? (d
        .prepare(`SELECT challenge_id, child_id, points FROM challenge_entries WHERE completed_at IS NOT NULL AND challenge_id IN (${placeholders(ids.length)})`)
        .all(...ids) as Array<{ challenge_id: string; child_id: string; points: number }>)
    : [];
  const weekOf = new Map(allRows.map((r) => [r.id, r.week_key]));
  const wins = new Map<string, number>();
  for (const r of allRows) for (const w of JSON.parse(r.winner_ids_json || "[]") as string[]) wins.set(w, (wins.get(w) || 0) + 1);
  const players = fam.kids.filter((k) => rows.some((ch) => eligible(ch, k)) || entries.some((e) => e.child_id === k.id));
  const compDays = competitionDays(week);
  const leaderboard = players
    .map((k) => {
      const mine = entries.filter((e) => e.child_id === k.id);
      return {
        ...pub(k),
        // نتيجة الأسبوع من ١٠٠ — same shared score as family/sibling/honor,
        // shown beside (never confused with) daily-challenge points.
        week_result: scoreChildWeek(
          k.id, k.grade_level, week,
          competitionActivityFor(k.id, compDays[0], compDays[5]),
          elapsedCompetitionDays(week), k.daily_goal_questions ?? undefined, today
        ).score,
        week_points: mine
          .filter((e) => {
            const k = weekOf.get(e.challenge_id) || "";
            return k >= week && k < dayKey(new Date(`${week}T12:00:00+03:00`).getTime() + 7 * DAY_MS);
          })
          .reduce((s, e) => s + e.points, 0),
        total_points: mine.reduce((s, e) => s + e.points, 0),
        wins: wins.get(k.id) || 0,
      };
    })
    .sort((a, b) => b.week_points - a.week_points || b.wins - a.wins || b.total_points - a.total_points);
  return {
    day,
    is_friday: day === null,
    next_day: nextChallengeDayKey(),
    week,
    ends_at: day ? challengeDayEndsAt(day) : challengeDayEndsAt(nextChallengeDayKey()),
    me: childId,
    challenges,
    leaderboard,
  };
}

function loadChallengeFor(childId: string, challengeId: string): { ch: ChallengeRow; me: FamilyKid } | { error: string; status: number } {
  const fam = familyOf(childId);
  if (!fam) return { error: "مش لاقي العيلة", status: 404 };
  const ch = db().prepare("SELECT * FROM family_challenges WHERE id = ? AND parent_id = ?").get(challengeId, fam.parentId) as unknown as ChallengeRow | undefined;
  if (!ch) return { error: "التحدي مش موجود", status: 404 };
  const me = fam.kids.find((k) => k.id === childId)!;
  if (!eligible(ch, me)) return { error: "التحدي ده مش لصفك", status: 403 };
  const day = challengeDayKey();
  if (!day) return { error: "النهارده الجمعة إجازة، مفيش تحدي جديد. التحدي الجاي يوم السبت", status: 410 };
  if (ch.week_key !== day) return { error: "التحدي ده خلص، شوف تحدي النهارده", status: 410 };
  return { ch, me };
}

/** Start (or resume) today's challenge. The server clock times it; one try per child per day. */
export function startChallenge(childId: string, challengeId: string) {
  const r = loadChallengeFor(childId, challengeId);
  if ("error" in r) return r;
  const d = db();
  const entry = d.prepare("SELECT * FROM challenge_entries WHERE challenge_id = ? AND child_id = ?").get(challengeId, childId) as
    | { completed_at: string | null; started_at: string; answers_json: string }
    | undefined;
  if (entry?.completed_at) return { error: "خلصت تحدي النهارده، استنى تحدي بكره", status: 409 };
  if (!entry) d.prepare("INSERT INTO challenge_entries (challenge_id, child_id, started_at, last_seen_at) VALUES (?, ?, ?, ?)").run(challengeId, childId, nowIso(), nowIso());
  const payload = JSON.parse(r.ch.payload_json);
  const startedAt = entry?.started_at || nowIso();
  if (r.ch.kind === "times") {
    // Restore answers saved so far; seconds_left is from the server start.
    let saved: unknown[] = [];
    try { const v = JSON.parse(entry?.answers_json || "[]"); if (Array.isArray(v)) saved = v; } catch { saved = []; }
    const elapsed = Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 1000));
    return {
      id: r.ch.id, kind: "times" as const, title: r.ch.title, facts: payload.facts, seconds: payload.seconds,
      saved_answers: saved, seconds_left: Math.max(0, (payload.seconds || TIMES_CHALLENGE_SECONDS) - elapsed),
    };
  }
  const ids: string[] = payload.question_ids || [];
  const rows = ids.length
    ? (d.prepare(`SELECT id, question_type, prompt, options_json FROM questions WHERE id IN (${placeholders(ids.length)})`).all(...ids) as Array<{
        id: string; question_type: string; prompt: string; options_json: string;
      }>)
    : [];
  const map = new Map(rows.map((x) => [x.id, x]));
  const questions = ids
    .filter((id) => map.has(id))
    .map((id) => {
      const q = map.get(id)!;
      return {
        id,
        question_type: q.question_type,
        prompt: q.prompt,
        options: q.question_type === "true_false" ? ["صح", "خطأ"] : shuffle(parseOptions(q.options_json), seededRandom(challengeId + id)),
      };
    });
  const saved = parseSavedAnswers(entry?.answers_json);
  const shown = new Set(questions.map((q) => q.id));
  const savedShown = Object.fromEntries(Object.entries(saved).filter(([k]) => shown.has(k)));
  // Resuming: the time away is not solving time, so restart the activity
  // clock from now instead of counting the whole gap in the duration.
  if (entry) {
    d.prepare("UPDATE challenge_entries SET last_seen_at = ? WHERE challenge_id = ? AND child_id = ? AND completed_at IS NULL")
      .run(nowIso(), challengeId, childId);
  }
  const activeRow = entry
    ? (d.prepare("SELECT active_sec FROM challenge_entries WHERE challenge_id = ? AND child_id = ?").get(challengeId, childId) as { active_sec: number } | undefined)
    : undefined;
  return {
    id: r.ch.id, kind: "grade" as const, title: r.ch.title, questions,
    saved_answers: savedShown,
    resumed_answered: Object.keys(savedShown).length,
    active_sec: Math.max(0, Number(activeRow?.active_sec || 0)),
  };
}

/** Save challenge answers-so-far on the server (fill gaps only; first answer locks). */
export function saveChallengeAnswers(childId: string, challengeId: string, answersRaw: unknown) {
  const r = loadChallengeFor(childId, challengeId);
  if ("error" in r) return r;
  const d = db();
  const entry = d.prepare("SELECT completed_at, answers_json FROM challenge_entries WHERE challenge_id = ? AND child_id = ?").get(challengeId, childId) as
    | { completed_at: string | null; answers_json: string }
    | undefined;
  if (!entry) return { error: "ابدأ التحدي الأول", status: 400 };
  if (entry.completed_at) return { ok: true as const };
  const payload = JSON.parse(r.ch.payload_json);
  if (r.ch.kind === "times") {
    const facts = (payload.facts || []) as Array<{ a: number; b: number }>;
    let saved: Array<{ a: number; b: number; given: unknown }> = [];
    try { const v = JSON.parse(entry.answers_json || "[]"); if (Array.isArray(v)) saved = v; } catch { saved = []; }
    const given = Array.isArray(answersRaw) ? (answersRaw as Array<{ a?: unknown; b?: unknown; given?: unknown }>) : [];
    // Answered prefix only, by fact index (facts may repeat later).
    const prefix: Array<{ a: number; b: number; given: unknown }> = [];
    for (let i = 0; i < facts.length; i++) {
      const f = facts[i];
      const prev = saved[i];
      const g = given[i];
      const val =
        prev && prev.given !== null && prev.given !== undefined && prev.given !== ""
          ? prev.given
          : g && Number(g.a) === f.a && Number(g.b) === f.b
            ? g.given
            : null;
      if (val === null || val === undefined || val === "") break;
      prefix.push({ a: f.a, b: f.b, given: val });
    }
    d.prepare("UPDATE challenge_entries SET answers_json = ? WHERE challenge_id = ? AND child_id = ? AND completed_at IS NULL")
      .run(JSON.stringify(prefix).slice(0, 20000), challengeId, childId);
    return { ok: true as const, saved_answers: prefix };
  }
  const ids: string[] = payload.question_ids || [];
  touchChallengeActivity(childId, challengeId);
  const merged = mergeSavedAnswers(parseSavedAnswers(entry.answers_json), answersRaw, new Set(ids));
  d.prepare("UPDATE challenge_entries SET answers_json = ? WHERE challenge_id = ? AND child_id = ? AND completed_at IS NULL")
    .run(JSON.stringify(merged).slice(0, 20000), challengeId, childId);
  return { ok: true as const, saved_answers: merged };
}

export function submitChallenge(childId: string, challengeId: string, body: { answers?: unknown }) {
  const r = loadChallengeFor(childId, challengeId);
  if ("error" in r) return r;
  const d = db();
  const entry = d.prepare("SELECT * FROM challenge_entries WHERE challenge_id = ? AND child_id = ?").get(challengeId, childId) as
    | { completed_at: string | null; started_at: string; answers_json: string }
    | undefined;
  if (!entry) return { error: "ابدأ التحدي الأول", status: 400 };
  if (entry.completed_at) return { error: "اتسجلت نتيجتك قبل كده", status: 409 };
  const payload = JSON.parse(r.ch.payload_json);
  // Grade challenges use accumulated active time (resume gaps excluded);
  // the timed times-table challenge keeps wall-clock duration.
  const duration =
    r.ch.kind === "grade"
      ? Math.max(1, touchChallengeActivity(childId, challengeId))
      : Math.max(1, Math.round((Date.now() - new Date(entry.started_at).getTime()) / 1000));
  let score = 0;
  let total = 0;
  let points = 0;
  let details: unknown[] = [];
  if (r.ch.kind === "times") {
    const facts = payload.facts as Array<{ a: number; b: number }>;
    const payloadGiven = Array.isArray(body.answers) ? (body.answers as Array<{ a?: unknown; b?: unknown; given?: unknown }>) : [];
    // Merge with answers saved on the server as the child went (saved wins
    // per fact; payload fills gaps) so a late/empty submit keeps the work.
    let saved: Array<{ a?: unknown; b?: unknown; given?: unknown }> = [];
    try { const v = JSON.parse(entry.answers_json || "[]"); if (Array.isArray(v)) saved = v; } catch { saved = []; }
    const given = facts.map((f, i) => {
      const sv = saved[i];
      if (sv && Number(sv.a) === f.a && Number(sv.b) === f.b && sv.given !== null && sv.given !== undefined && sv.given !== "") return sv;
      return payloadGiven[i];
    });
    // Answered facts only: unanswered facts never inflate the total.
    const inTime = duration <= TIMES_CHALLENGE_SECONDS + 10;
    given.forEach((g, i) => {
      const f = facts[i];
      const answered =
        Boolean(g) && Number(g?.a) === f.a && Number(g?.b) === f.b &&
        g?.given !== null && g?.given !== undefined && g?.given !== "";
      if (!answered) return;
      total++;
      if (Number(g?.given) === factAnswer(f)) score++;
    });
    details = given.map((g, i) => ({ a: facts[i].a, b: facts[i].b, given: g?.given ?? null, answer: factAnswer(facts[i]) }));
    points = score * 5 + (inTime && score >= 25 ? 15 : 0);
  } else {
    const ids: string[] = payload.question_ids || [];
    const answers = mergeSavedAnswers(parseSavedAnswers(entry.answers_json), body.answers, new Set(ids));
    const rows = ids.length
      ? (d.prepare(`SELECT id, prompt, correct_answer, explanation_ar FROM questions WHERE id IN (${placeholders(ids.length)})`).all(...ids) as Array<{
          id: string; prompt: string; correct_answer: string; explanation_ar: string;
        }>)
      : [];
    const out: Array<{ id: string; prompt: string; given: string; correct_answer: string; ok: boolean; explanation_ar: string }> = [];
    for (const q of rows) {
      const given = typeof answers[q.id] === "string" ? String(answers[q.id]).slice(0, 300) : "";
      const answered = given.trim() !== "";
      const ok = answered && normalizeAnswer(given) === normalizeAnswer(q.correct_answer);
      out.push({ id: q.id, prompt: q.prompt, given, correct_answer: q.correct_answer, ok, explanation_ar: q.explanation_ar });
      // Unanswered: not counted, not a mistake-notebook entry.
      if (!answered) continue;
      total++;
      if (ok) score++;
      recordItemReview(childId, "question", q.id, ok, "challenge");
    }
    details = out;
    // 10 points per right answer, +20 for a perfect run of the full set,
    // + up to 10 for speed (under 20s per answered question).
    const speed =
      total > 0 && score >= Math.ceil(total * 0.7)
        ? Math.max(0, Math.min(10, Math.round((total * 20 - duration) / (total * 2))))
        : 0;
    points = score * 10 + (total > 0 && total === rows.length && score === total ? 20 : 0) + speed;
  }
  const upd = d.prepare(
    "UPDATE challenge_entries SET completed_at = ?, score = ?, total = ?, duration_sec = ?, points = ?, answers_json = ? WHERE challenge_id = ? AND child_id = ? AND completed_at IS NULL"
  ).run(nowIso(), score, total, duration, points, JSON.stringify(details).slice(0, 20000), challengeId, childId);
  if (Number(upd.changes) === 0) return { error: "اتسجلت نتيجتك قبل كده", status: 409 };
  if (total > 0) grantBadge(childId, "challenger");
  const xp = total > 0 ? awardActivityXp(childId, "challenge", Math.round(points / 5), challengeId, 60) : 0;
  return { score, total, points, duration_sec: duration, xp, details };
}

/** تقييم إجابة سؤال واحد في التحدي اليومي دون كشف الإجابة الصحيحة. */
export function checkChallengeAnswer(
  childId: string,
  challengeId: string,
  questionId: string,
  answer: string
) {
  const r = loadChallengeFor(childId, challengeId);
  if ("error" in r) return { ok: false as const, error: r.error, status: r.status };
  if (r.ch.kind !== "grade") return { ok: false as const, error: "التحدي مش أسئلة صف", status: 400 };
  const d = db();
  const entry = d
    .prepare("SELECT completed_at, answers_json FROM challenge_entries WHERE challenge_id = ? AND child_id = ?")
    .get(challengeId, childId) as { completed_at: string | null; answers_json: string } | undefined;
  if (!entry || entry.completed_at) {
    return { ok: false as const, error: "التحدي غير نشط", status: 409 };
  }
  const payload = JSON.parse(r.ch.payload_json) as { question_ids?: string[] };
  if (!Array.isArray(payload.question_ids) || !payload.question_ids.includes(questionId)) {
    return { ok: false as const, error: "السؤال مش في التحدي ده", status: 404 };
  }
  const row = d
    .prepare("SELECT correct_answer FROM questions WHERE id = ?")
    .get(questionId) as { correct_answer: string } | undefined;
  if (!row) return { ok: false as const, error: "السؤال مش موجود", status: 404 };
  const given = String(answer || "").trim().slice(0, 300);
  // Persist immediately (first answer locks) so reopening restores it and
  // a late/empty submit cannot erase it.
  const saved = parseSavedAnswers(entry.answers_json);
  const locked = saved[questionId];
  if (given !== "" && !locked) {
    touchChallengeActivity(childId, challengeId);
    saved[questionId] = given;
    d.prepare("UPDATE challenge_entries SET answers_json = ? WHERE challenge_id = ? AND child_id = ? AND completed_at IS NULL")
      .run(JSON.stringify(saved).slice(0, 20000), challengeId, childId);
  }
  return {
    ok: true as const,
    correct: given !== "" && normalizeAnswer(given) === normalizeAnswer(row.correct_answer),
  };
}
