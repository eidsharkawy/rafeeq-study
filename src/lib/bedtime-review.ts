import { dayKey } from "./dates";
import { getDb, getWeakWords, recordWordProgress } from "./db";
import { ensureEightIdeasSchema } from "./eight-ideas";
import { awardActivityXp } from "./gamification";
import { isRightAnswer } from "./learn-shared";
import { parseOptions, recordItemReview, visibleFolders } from "./learning";
import {
  bedtimeSummary,
  buildWordMeaningOptions,
  pickBedtimeItems,
  type BedtimeQuestionCandidate,
  type BedtimeWordCandidate,
} from "./bedtime-review-core";

/**
 * «راجع قبل ما تنام» — server side. Additive only: one lazy table holds
 * the day's snapshot (built on first «ابدأ», never on a card peek, so a
 * morning home-screen view cannot freeze a stale set before the day's
 * mistakes happen). Answering feeds the existing systems: notebook
 * questions go through recordItemReview (so two correct in a row still
 * master them out of دفتر الأخطاء) and words through recordWordProgress.
 * Completion XP is granted once per day.
 */

export const BEDTIME_DDL = `
  CREATE TABLE IF NOT EXISTS bedtime_reviews (
    child_id TEXT NOT NULL,
    day TEXT NOT NULL,
    items_json TEXT NOT NULL,
    answers_json TEXT NOT NULL DEFAULT '{}',
    completed_at TEXT,
    xp INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, day)
  );
`;

let schemaReady = false;
export function ensureBedtimeSchema() {
  if (schemaReady) return;
  ensureEightIdeasSchema();
  getDb().exec(BEDTIME_DDL);
  schemaReady = true;
}
function db() {
  ensureBedtimeSchema();
  return getDb();
}
const nowIso = () => new Date().toISOString();

export interface BedtimeItem {
  id: string;
  kind: "question" | "word";
  ref_id: string;
  source_label: string;
  question: { id: string; question_type: string; prompt: string; options: string[] };
  correct_answer: string;
  explanation_ar: string;
}

interface BedtimeRow {
  items_json: string;
  answers_json: string;
  completed_at: string | null;
  xp: number;
}

type Answers = Record<string, { answer: string; correct: boolean }>;

function questionCandidates(childId: string, today: string) {
  const visibleIds = new Set(visibleFolders(childId).map((f) => f.id));
  const rows = db()
    .prepare(
      `SELECT m.question_id, m.folder_id, m.wrong_count, m.last_wrong_at,
              q.prompt, q.question_type, q.options_json, q.correct_answer, q.explanation_ar
       FROM mistake_notebook m JOIN questions q ON q.id = m.question_id
       WHERE m.child_id = ? AND m.status = 'open'
       ORDER BY m.last_wrong_at DESC, m.wrong_count DESC`
    )
    .all(childId) as Array<{
    question_id: string;
    folder_id: string;
    wrong_count: number;
    last_wrong_at: string | null;
    prompt: string;
    question_type: string;
    options_json: string;
    correct_answer: string;
    explanation_ar: string;
  }>;
  return rows
    .filter((r) => visibleIds.has(r.folder_id))
    .map((r) => ({
      candidate: {
        question_id: r.question_id,
        wrong_today: Boolean(r.last_wrong_at && dayKey(new Date(r.last_wrong_at)) === today),
        wrong_count: Number(r.wrong_count || 0),
      } satisfies BedtimeQuestionCandidate,
      row: r,
    }))
    .sort((a, b) => Number(b.candidate.wrong_today) - Number(a.candidate.wrong_today));
}

function wordCandidates(childId: string, today: string): BedtimeWordCandidate[] {
  const out: BedtimeWordCandidate[] = [];
  const seen = new Set<string>();
  // Today's words are read, never assigned here (assignment belongs to
  // words-of-the-day; a bedtime peek must not create the day's words).
  try {
    const rows = db()
      .prepare(
        `SELECT w.id, w.word, w.meaning_ar, w.emoji FROM words_of_day wod
         JOIN vocab_words w ON w.id = wod.word_id
         WHERE wod.child_id = ? AND wod.day = ? ORDER BY wod.position ASC`
      )
      .all(childId, today) as Array<{ id: string; word: string; meaning_ar: string; emoji: string }>;
    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({ word_id: r.id, word: r.word, meaning_ar: r.meaning_ar, emoji: r.emoji || "📝", source: "today" });
    }
  } catch {
    /* words_of_day may not exist yet */
  }
  for (const w of getWeakWords(30, childId)) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    out.push({ word_id: w.id, word: w.word, meaning_ar: w.meaning_ar, emoji: w.emoji || "📝", source: "weak" });
  }
  return out;
}

function loadRow(childId: string, day: string): BedtimeRow | undefined {
  return db()
    .prepare("SELECT items_json, answers_json, completed_at, xp FROM bedtime_reviews WHERE child_id = ? AND day = ?")
    .get(childId, day) as BedtimeRow | undefined;
}

function publicPayload(childId: string, day: string, row: BedtimeRow | undefined, available: number) {
  const items = row ? (JSON.parse(row.items_json) as BedtimeItem[]) : [];
  const answers = row ? (JSON.parse(row.answers_json) as Answers) : {};
  const answered = items.filter((i) => answers[i.id]).length;
  const correct = items.filter((i) => answers[i.id]?.correct).length;
  return {
    day,
    started: Boolean(row),
    available,
    xp: Number(row?.xp || 0),
    summary: bedtimeSummary(items.length, answered, correct),
    items: items.map((i) => ({
      id: i.id,
      kind: i.kind,
      ref_id: i.ref_id,
      source_label: i.source_label,
      question: i.question,
      answered: Boolean(answers[i.id]),
      correct: answers[i.id] ? answers[i.id].correct : null,
      // Reveal only after answering, like the rest of the app.
      correct_answer: answers[i.id] ? i.correct_answer : null,
      explanation_ar: answers[i.id] ? i.explanation_ar : "",
    })),
  };
}

/** Card peek: counts + done state only; never builds the snapshot. */
export function peekBedtimeReview(childId: string) {
  const today = dayKey();
  const row = loadRow(childId, today);
  if (row) return publicPayload(childId, today, row, 0);
  const available = pickBedtimeItems(
    questionCandidates(childId, today).map((q) => q.candidate),
    wordCandidates(childId, today),
    `${childId}:${today}`
  ).length;
  return publicPayload(childId, today, undefined, available);
}

/** Build (once per day) and return tonight's set. */
export function startBedtimeReview(childId: string) {
  const today = dayKey();
  const existing = loadRow(childId, today);
  if (existing) return publicPayload(childId, today, existing, 0);

  const questions = questionCandidates(childId, today);
  const words = wordCandidates(childId, today);
  const picks = pickBedtimeItems(
    questions.map((q) => q.candidate),
    words,
    `${childId}:${today}`
  );
  const byQuestionId = new Map(questions.map((q) => [q.candidate.question_id, q.row]));
  const items: BedtimeItem[] = [];
  for (const pick of picks) {
    if (pick.kind === "question") {
      const r = byQuestionId.get(pick.question_id);
      if (!r) continue;
      items.push({
        id: `q:${r.question_id}`,
        kind: "question",
        ref_id: r.question_id,
        source_label: pick.wrong_today ? "غلطة النهارده" : "من دفتر أخطائك",
        question: {
          id: r.question_id,
          question_type: r.question_type,
          prompt: r.prompt,
          options: parseOptions(r.options_json),
        },
        correct_answer: r.correct_answer,
        explanation_ar: r.explanation_ar || "",
      });
    } else {
      const options = buildWordMeaningOptions(pick.word, words, `${childId}:${today}:${pick.word.word_id}`);
      if (!options) continue;
      items.push({
        id: `w:${pick.word.word_id}`,
        kind: "word",
        ref_id: pick.word.word_id,
        source_label: pick.word.source === "today" ? "من كلمات النهارده" : "كلمة صعبة عليك",
        question: {
          id: pick.word.word_id,
          question_type: "mcq",
          prompt: `ما معنى كلمة «${pick.word.word}»؟ ${pick.word.emoji}`,
          options,
        },
        correct_answer: pick.word.meaning_ar.trim(),
        explanation_ar: "",
      });
    }
  }
  if (items.length === 0) return publicPayload(childId, today, undefined, 0);
  const now = nowIso();
  db()
    .prepare(
      `INSERT OR IGNORE INTO bedtime_reviews (child_id, day, items_json, answers_json, created_at, updated_at)
       VALUES (?, ?, ?, '{}', ?, ?)`
    )
    .run(childId, today, JSON.stringify(items), now, now);
  return publicPayload(childId, today, loadRow(childId, today), items.length);
}

export function answerBedtimeItem(childId: string, itemId: string, answer: string) {
  const today = dayKey();
  const row = loadRow(childId, today);
  if (!row) return { ok: false as const, error: "ابدأ مراجعة قبل النوم الأول" };
  const items = JSON.parse(row.items_json) as BedtimeItem[];
  const answers = JSON.parse(row.answers_json) as Answers;
  const item = items.find((i) => i.id === itemId);
  if (!item) return { ok: false as const, error: "السؤال مش موجود في مراجعة النهارده" };
  if (answers[itemId]) {
    // Idempotent: a re-tap/retry never double-records progress or XP.
    return {
      ok: true as const,
      correct: answers[itemId].correct,
      correctAnswer: item.correct_answer,
      explanation_ar: item.explanation_ar,
      already: true,
      payload: publicPayload(childId, today, row, items.length),
    };
  }
  const correct = isRightAnswer(String(answer || ""), item.correct_answer);
  if (item.kind === "question") recordItemReview(childId, "question", item.ref_id, correct, "bedtime");
  else recordWordProgress(item.ref_id, correct, "bedtime", childId);
  answers[itemId] = { answer: String(answer || ""), correct };
  const done = items.every((i) => answers[i.id]);
  let xp = Number(row.xp || 0);
  if (done && !row.completed_at) {
    xp = awardActivityXp(childId, "bedtime", 10, today);
  }
  db()
    .prepare(
      "UPDATE bedtime_reviews SET answers_json = ?, completed_at = COALESCE(completed_at, ?), xp = ?, updated_at = ? WHERE child_id = ? AND day = ?"
    )
    .run(JSON.stringify(answers), done ? nowIso() : null, xp, nowIso(), childId, today);
  return {
    ok: true as const,
    correct,
    correctAnswer: item.correct_answer,
    explanation_ar: item.explanation_ar,
    already: false,
    payload: publicPayload(childId, today, loadRow(childId, today), items.length),
  };
}
