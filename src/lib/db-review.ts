/**
 * Spaced-repetition review, activity/streak and lesson-summary data access, extracted from db.ts (Wonder audit A7, round 3).
 * db.ts re-exports every function here, so existing imports from
 * "@/lib/db" keep working unchanged. This module must only depend on
 * getDb/types and pure helpers — never on db.ts internals.
 */
import { dayKey, endOfTodayIso } from "./dates";
import { getDb, hiddenFolderExclusion, libraryIdForChild, wordsWithProgressSql } from "./db";
import type { LessonSummaryContent } from "./lesson-summary-core";
import type { VocabWord } from "./types";

/** Words due for review today (Leitner schedule) plus a few never-reviewed words. */
export function getDueWords(childId: string, limit = 20, newLimit = 5): VocabWord[] {
  const db = getDb();
  const hidden = hiddenFolderExclusion(childId, "w.folder_id");
  const due = db
    .prepare(
      `SELECT w.* FROM ${wordsWithProgressSql()} w
       JOIN folders f ON w.folder_id = f.id
       WHERE f.child_id IN (?, ?) AND w.next_review_at IS NOT NULL AND w.next_review_at <= ?${hidden.clause}
       ORDER BY w.next_review_at ASC, w.mastery_level ASC
       LIMIT ?`
    )
    .all(childId, childId, libraryIdForChild(childId) || childId, endOfTodayIso(), ...hidden.params, limit) as unknown as VocabWord[];
  const room = Math.min(newLimit, Math.max(0, limit - due.length));
  if (room === 0) return due;
  const fresh = db
    .prepare(
      `SELECT w.* FROM ${wordsWithProgressSql()} w
       JOIN folders f ON w.folder_id = f.id
       WHERE f.child_id IN (?, ?) AND w.next_review_at IS NULL${hidden.clause}
       ORDER BY w.created_at ASC
       LIMIT ?`
    )
    .all(childId, childId, libraryIdForChild(childId) || childId, ...hidden.params, room) as unknown as VocabWord[];
  return [...due, ...fresh];
}

export function getReviewSummary(childId: string) {
  const db = getDb();
  const hidden = hiddenFolderExclusion(childId, "w.folder_id");
  const dueRow = db
    .prepare(
      `SELECT COUNT(*) AS n FROM ${wordsWithProgressSql()} w
       JOIN folders f ON w.folder_id = f.id
       WHERE f.child_id IN (?, ?) AND w.next_review_at IS NOT NULL AND w.next_review_at <= ?${hidden.clause}`
    )
    .get(childId, childId, libraryIdForChild(childId) || childId, endOfTodayIso(), ...hidden.params) as { n: number };
  const newRow = db
    .prepare(
      `SELECT COUNT(*) AS n FROM ${wordsWithProgressSql()} w
       JOIN folders f ON w.folder_id = f.id
       WHERE f.child_id IN (?, ?) AND w.next_review_at IS NULL
         ${hidden.clause}`
    )
    .get(childId, childId, libraryIdForChild(childId) || childId, ...hidden.params) as { n: number };
  const todayRow = db
    .prepare(
      `SELECT COUNT(DISTINCT word_id) AS words, COALESCE(SUM(correct), 0) AS correct, COUNT(*) AS attempts
       FROM word_attempts WHERE child_id = ? AND day = ?`
    )
    .get(childId, dayKey()) as { words: number; correct: number; attempts: number };
  return {
    dueCount: Number(dueRow.n || 0),
    newCount: Number(newRow.n || 0),
    reviewedToday: Number(todayRow.words || 0),
    attemptsToday: Number(todayRow.attempts || 0),
    correctToday: Number(todayRow.correct || 0),
  };
}

/** Words the child got wrong most often in the last N days (from logged attempts). */
export function getRecentMistakes(childId: string, days = 14, limit = 15) {
  const db = getDb();
  return db
    .prepare(
      `SELECT w.*, SUM(CASE WHEN a.correct = 0 THEN 1 ELSE 0 END) AS recent_wrong, COUNT(*) AS recent_attempts
       FROM word_attempts a
       JOIN ${wordsWithProgressSql()} w ON w.id = a.word_id
       WHERE a.child_id = ? AND a.day >= ?
       GROUP BY w.id
       HAVING recent_wrong > 0
       ORDER BY recent_wrong DESC, recent_attempts DESC
       LIMIT ?`
    )
    .all(childId, childId, dayKeyFromOffset(days), limit) as unknown as Array<
    VocabWord & { recent_wrong: number; recent_attempts: number }
  >;
}

function dayKeyFromOffset(days: number): string {
  return dayKey(Date.now() - days * 24 * 60 * 60 * 1000);
}

/** Distinct active days (Riyadh calendar) for a child, newest first. */
export function getActivityDays(childId: string, maxDays = 400): string[] {
  const db = getDb();
  const days = new Set<string>();
  const xpDays = db
    .prepare("SELECT DISTINCT day FROM xp_events WHERE child_id = ? ORDER BY day DESC LIMIT ?")
    .all(childId, maxDays) as Array<{ day: string }>;
  for (const r of xpDays) days.add(r.day);
  const attemptDays = db
    .prepare("SELECT DISTINCT day FROM word_attempts WHERE child_id = ? ORDER BY day DESC LIMIT ?")
    .all(childId, maxDays) as Array<{ day: string }>;
  for (const r of attemptDays) days.add(r.day);
  // Sessions recorded before XP tracking existed only have a UTC timestamp.
  const sessionRows = db
    .prepare("SELECT created_at FROM practice_sessions WHERE child_id = ? ORDER BY created_at DESC LIMIT 2000")
    .all(childId) as Array<{ created_at: string }>;
  for (const r of sessionRows) {
    const t = Date.parse(r.created_at);
    if (Number.isFinite(t)) days.add(dayKey(t));
  }
  return Array.from(days).sort().reverse();
}

/** Current streak (alive if the child was active today or yesterday) and the best streak. */
export function computeStreak(childId: string): { current: number; best: number; activeToday: boolean } {
  const days = getActivityDays(childId);
  if (days.length === 0) return { current: 0, best: 0, activeToday: false };
  const set = new Set(days);
  const prevDay = (d: string) => {
    const t = Date.parse(`${d}T12:00:00+03:00`) - 24 * 60 * 60 * 1000;
    return dayKey(t);
  };
  const today = dayKey();
  const activeToday = set.has(today);
  let cursor: string | null = activeToday ? today : set.has(prevDay(today)) ? prevDay(today) : null;
  let current = 0;
  while (cursor && set.has(cursor)) {
    current += 1;
    cursor = prevDay(cursor);
  }
  let best = 0;
  let run = 0;
  let last = "";
  for (const d of [...days].reverse()) {
    run = last && prevDay(d) === last ? run + 1 : 1;
    best = Math.max(best, run);
    last = d;
  }
  return { current, best: Math.max(best, current), activeToday };
}

export function getWordText(wordId: string): string | null {
  const row = getDb().prepare("SELECT word FROM vocab_words WHERE id = ?").get(wordId) as
    | { word: string }
    | undefined;
  return row?.word ?? null;
}


// ---------- Lesson explanatory summaries (ملخص الدرس) ----------

export interface LessonSummaryRecord {
  folder_id: string;
  content: LessonSummaryContent;
  model: string;
  generated_by: string;
  created_at: string;
  updated_at: string;
}

export function getLessonSummary(folderId: string): LessonSummaryRecord | null {
  const row = getDb()
    .prepare("SELECT * FROM lesson_summaries WHERE folder_id = ?")
    .get(folderId) as
    | { folder_id: string; content_json: string; model: string; generated_by: string; created_at: string; updated_at: string }
    | undefined;
  if (!row) return null;
  try {
    return {
      folder_id: row.folder_id,
      content: JSON.parse(row.content_json) as LessonSummaryContent,
      model: row.model,
      generated_by: row.generated_by,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  } catch {
    return null;
  }
}

export function saveLessonSummary(input: {
  folderId: string;
  content: LessonSummaryContent;
  model: string;
  sourceChars: number;
  generatedBy: string;
}) {
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO lesson_summaries (folder_id, content_json, model, source_chars, generated_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(folder_id) DO UPDATE SET
         content_json = excluded.content_json,
         model = excluded.model,
         source_chars = excluded.source_chars,
         generated_by = excluded.generated_by,
         updated_at = excluded.updated_at`
    )
    .run(input.folderId, JSON.stringify(input.content), input.model, input.sourceChars, input.generatedBy, now, now);
  // A new or changed summary gets its spoken (free Edge TTS) version in the background.
  void import("./summary-audio")
    .then((m) => m.queueSummaryAudio(input.folderId))
    .catch(() => {});
}

export function deleteLessonSummary(folderId: string) {
  getDb().prepare("DELETE FROM lesson_summaries WHERE folder_id = ?").run(folderId);
}
