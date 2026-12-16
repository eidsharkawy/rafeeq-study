import { dayKey } from "./dates";
import { getChildById, getDb, recordPracticeSession, recordWordProgress } from "./db";
import { awardSessionXp, awardWordXp } from "./gamification";
import {
  descendantsOf,
  ensureLearningSchema,
  getSpacedReviewOutlook,
  parseOptions,
  placeholders,
  recordItemReview,
  shuffle,
  visibleFolders,
} from "./learning";
import { ensureParentQuizzesSchema } from "./parent-quizzes";
import { ensureChoiceQuestion } from "./quiz-choice-helper";
import { ensureTimesSchema, gradeAnswers, recordAnswers } from "./times-tables";

/**
 * Smart parent dashboard (phase 2): per child, the last 7 days of activity plus
 * the concrete weak points behind it — weakest subjects/units, weak/forgotten
 * words, and the times-tables facts the child keeps missing — and a focused
 * review session generated from exactly those weak points.
 *
 * Read-only reporting over existing tables; the only writes happen when the
 * child answers the focused review, through the same recorders the daily
 * review and times-tables review already use.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function shiftDay(day: string, n: number): string {
  return dayKey(Date.parse(`${day}T12:00:00+03:00`) + n * DAY_MS);
}
function dayStartIso(day: string): string {
  return new Date(`${day}T00:00:00+03:00`).toISOString();
}
function pct(a: number, b: number): number | null {
  return b > 0 ? Math.round((a / b) * 100) : null;
}

// ---------------------------------------------------------------- pure ranking

export interface WeakWordRow {
  id: string;
  word: string;
  meaning_ar: string;
  emoji: string;
  folder_id: string;
  mastery_level: number;
  correct_count: number;
  wrong_count: number;
  next_review_at: string | null;
  recent_wrong: number;
}

export interface WeakWord extends WeakWordRow {
  score: number;
  due: boolean;
  /** Was progressing (mastery >= 2) but its review date passed: likely forgotten. */
  forgotten: boolean;
}

/** Rank weak words: repeated + recent mistakes first, due/forgotten boosted, mastered words dropped. */
export function rankWeakWords(rows: WeakWordRow[], nowIso: string, limit = 12): WeakWord[] {
  return rows
    .filter((r) => r.wrong_count > 0 && r.mastery_level < 5)
    .map((r) => {
      const due = Boolean(r.next_review_at && r.next_review_at <= nowIso);
      const forgotten = due && r.mastery_level >= 2;
      const score =
        r.wrong_count * 2 - r.correct_count + r.recent_wrong * 3 + (due ? 2 : 0) + (forgotten ? 2 : 0) - r.mastery_level;
      return { ...r, score, due, forgotten };
    })
    .filter((r) => r.wrong_count >= r.correct_count || r.mastery_level < 3 || r.due)
    .sort((a, b) => b.score - a.score || b.wrong_count - a.wrong_count || a.word.localeCompare(b.word))
    .slice(0, limit);
}

export interface WeakFactRow {
  a: number;
  b: number;
  attempts: number;
  wrong: number;
  review_stage: number;
  next_review_at: string;
}

export interface WeakFact extends WeakFactRow {
  answer: number;
  errorRate: number;
  due: boolean;
}

/** Rank missed multiplication facts by mistakes, then error rate; due facts first among equals. */
export function rankWeakFacts(rows: WeakFactRow[], nowIso: string, limit = 12): WeakFact[] {
  return rows
    .filter((r) => r.wrong > 0 && r.attempts > 0)
    .map((r) => ({
      ...r,
      answer: r.a * r.b,
      errorRate: Math.round((r.wrong / r.attempts) * 100),
      due: Boolean(r.review_stage > 0 && r.next_review_at && r.next_review_at <= nowIso),
    }))
    .sort(
      (x, y) =>
        y.wrong - x.wrong || y.errorRate - x.errorRate || Number(y.due) - Number(x.due) || x.a - y.a || x.b - y.b
    )
    .slice(0, limit);
}

export interface WeakTable {
  table: number;
  attempts: number;
  wrong: number;
  accuracy: number | null;
  mastered: boolean;
  bestAccuracy: number | null;
}

/** Aggregate fact mistakes per table (the `a` side), weakest first. */
export function weakTablesFromFacts(
  facts: WeakFactRow[],
  progress: Array<{ table_n: number; mastered: number; best_accuracy: number }>
): WeakTable[] {
  const byTable = new Map<number, { attempts: number; wrong: number }>();
  for (const f of facts) {
    const e = byTable.get(f.a) || { attempts: 0, wrong: 0 };
    e.attempts += f.attempts;
    e.wrong += f.wrong;
    byTable.set(f.a, e);
  }
  const prog = new Map(progress.map((p) => [p.table_n, p]));
  return [...byTable.entries()]
    .filter(([, e]) => e.wrong > 0)
    .map(([table, e]) => ({
      table,
      attempts: e.attempts,
      wrong: e.wrong,
      accuracy: pct(e.attempts - e.wrong, e.attempts),
      mastered: Number(prog.get(table)?.mastered || 0) === 1,
      bestAccuracy: prog.has(table) ? Math.round(Number(prog.get(table)!.best_accuracy) * 100) : null,
    }))
    .sort((x, y) => (x.accuracy ?? 100) - (y.accuracy ?? 100) || y.wrong - x.wrong || x.table - y.table);
}

/** Deterministic numeric options for a times fact: answer + near-miss distractors. */
export function timesOptions(a: number, b: number): number[] {
  const answer = a * b;
  const candidates = [answer + a, answer - a, answer + b, answer - b, answer + 1, answer - 1, a * (b + 1), (a + 1) * b];
  const opts = [answer];
  for (const c of candidates) {
    if (opts.length >= 4) break;
    if (c > 0 && !opts.includes(c)) opts.push(c);
  }
  // Stable pseudo-shuffle so the answer is not always first, same order every render.
  const seed = (a * 31 + b * 17) % opts.length;
  return [...opts.slice(seed), ...opts.slice(0, seed)];
}

/** Round-robin interleave of the three focus kinds, capped at `size`. */
export function interleaveFocus<T extends { kind: string }>(groups: T[][], size: number): T[] {
  const queues = groups.map((g) => [...g]);
  const out: T[] = [];
  while (out.length < size && queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      if (out.length >= size) break;
      const next = q.shift();
      if (next) out.push(next);
    }
  }
  return out;
}

// ---------------------------------------------------------------- dashboard

export interface SmartDashboard {
  child: { id: string; name: string; avatar: string; gradeLevel: string };
  range: { from: string; to: string; label: string };
  activity: {
    sessions: number;
    minutes: number;
    activeDays: number;
    accuracy: number | null;
    xp: number;
    tests: number;
    timesTests: number;
    parentQuizzes: number;
    mockExams: number;
    daily: Array<{ day: string; sessions: number; xp: number }>;
  };
  weakSubjects: Array<{ name: string; accuracy: number; sessions: number; questions: number }>;
  weakUnits: Array<{ folderId: string; unit: string; subject: string; accuracy: number; sessions: number; questions: number }>;
  weakWords: Array<{
    id: string;
    word: string;
    meaning: string;
    emoji: string;
    subject: string;
    wrong: number;
    correct: number;
    recentWrong: number;
    mastery: number;
    due: boolean;
    forgotten: boolean;
  }>;
  weakWordsTotal: number;
  dueWords: number;
  forgottenWords: number;
  times: {
    weakFacts: Array<{ a: number; b: number; answer: number; attempts: number; wrong: number; errorRate: number; due: boolean }>;
    weakTables: WeakTable[];
    dueFacts: number;
  };
  focus: { words: number; questions: number; times: number; total: number };
  /** Spaced-repetition load: due today, tomorrow, and within the next 7 days. */
  reviewOutlook: { dueToday: number; dueTomorrow: number; dueThisWeek: number };
}

interface SessionRow {
  folder_id: string | null;
  score: number;
  total: number;
  duration_sec: number;
  created_at: string;
}

export function getSmartDashboard(childId: string, now: Date = new Date()): SmartDashboard | null {
  const child = getChildById(childId);
  if (!child) return null;
  ensureTimesSchema();
  ensureLearningSchema();
  ensureParentQuizzesSchema();
  const db = getDb();
  const today = dayKey(now);
  const from = shiftDay(today, -6);
  const startIso = dayStartIso(from);
  const endIso = dayStartIso(shiftDay(today, 1));
  const nowIso = now.toISOString();

  const folders = visibleFolders(childId);
  const folderById = new Map(folders.map((f) => [f.id, f]));
  const subjectOf = (folderId: string | null): { id: string; name: string } | null => {
    let cur = folderId ? folderById.get(folderId) : undefined;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.kind === "subject") return { id: cur.id, name: cur.name };
      cur = cur.parent_id ? folderById.get(cur.parent_id) : undefined;
    }
    const f = folderId ? folderById.get(folderId) : undefined;
    return f ? { id: f.id, name: f.name } : null;
  };

  // --- last 7 days activity
  const sessions = db
    .prepare(
      `SELECT folder_id, score, total, duration_sec, created_at FROM practice_sessions
       WHERE child_id = ? AND created_at >= ? AND created_at < ?`
    )
    .all(childId, startIso, endIso) as unknown as SessionRow[];
  const tt = db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total, COALESCE(SUM(correct),0) AS correct,
              COALESCE(SUM(total * avg_ms),0) AS ms FROM tt_tests
       WHERE child_id = ? AND created_at >= ? AND created_at < ?`
    )
    .get(childId, startIso, endIso) as { n: number; total: number; correct: number; ms: number };
  const parentQuizzes = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM parent_quiz_attempts t
         JOIN parent_quiz_assignments a ON a.id = t.assignment_id
         WHERE a.child_id = ? AND t.finished_at >= ? AND t.finished_at < ?`
      )
      .get(childId, startIso, endIso) as { n: number }
  ).n;
  const mockExams = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM mock_exams
         WHERE child_id = ? AND finished_at IS NOT NULL AND finished_at >= ? AND finished_at < ?`
      )
      .get(childId, startIso, endIso) as { n: number }
  ).n;
  const xpRows = db
    .prepare("SELECT day, COALESCE(SUM(xp),0) AS xp FROM xp_events WHERE child_id = ? AND day >= ? AND day <= ? GROUP BY day")
    .all(childId, from, today) as Array<{ day: string; xp: number }>;
  const xpByDay = new Map(xpRows.map((r) => [r.day, Number(r.xp)]));

  const activeDaySet = new Set<string>();
  const sessionsByDay = new Map<string, number>();
  for (const s of sessions) {
    const d = dayKey(Date.parse(s.created_at));
    activeDaySet.add(d);
    sessionsByDay.set(d, (sessionsByDay.get(d) || 0) + 1);
  }
  for (const r of db
    .prepare("SELECT created_at FROM tt_tests WHERE child_id = ? AND created_at >= ? AND created_at < ?")
    .all(childId, startIso, endIso) as Array<{ created_at: string }>)
    activeDaySet.add(dayKey(Date.parse(r.created_at)));
  for (const r of db
    .prepare("SELECT DISTINCT day FROM word_attempts WHERE child_id = ? AND day >= ? AND day <= ?")
    .all(childId, from, today) as Array<{ day: string }>)
    activeDaySet.add(r.day);
  for (const d of xpByDay.keys()) activeDaySet.add(d);

  const daily = Array.from({ length: 7 }, (_, i) => {
    const day = shiftDay(from, i);
    return { day, sessions: sessionsByDay.get(day) || 0, xp: xpByDay.get(day) || 0 };
  });
  const sessionScore = sessions.reduce((s, r) => s + Number(r.score || 0), 0);
  const sessionTotal = sessions.reduce((s, r) => s + Number(r.total || 0), 0);
  const minutes = Math.round(
    (sessions.reduce((s, r) => s + Number(r.duration_sec || 0), 0) + Number(tt.ms) / 1000) / 60
  );

  // --- weakest subjects / units (last 7 days)
  const subjAgg = new Map<string, { name: string; score: number; total: number; sessions: number }>();
  const unitAgg = new Map<string, { folderId: string; unit: string; subject: string; score: number; total: number; sessions: number }>();
  for (const s of sessions) {
    if (Number(s.total || 0) <= 0) continue;
    const sub = subjectOf(s.folder_id);
    if (sub) {
      const e = subjAgg.get(sub.id) || { name: sub.name, score: 0, total: 0, sessions: 0 };
      e.score += Number(s.score || 0);
      e.total += Number(s.total || 0);
      e.sessions += 1;
      subjAgg.set(sub.id, e);
    }
    const folder = s.folder_id ? folderById.get(s.folder_id) : undefined;
    if (folder && folder.kind === "unit") {
      const u = unitAgg.get(folder.id) || { folderId: folder.id, unit: folder.name, subject: sub?.name || "", score: 0, total: 0, sessions: 0 };
      u.score += Number(s.score || 0);
      u.total += Number(s.total || 0);
      u.sessions += 1;
      unitAgg.set(folder.id, u);
    }
  }
  if (Number(tt.n) > 0 && Number(tt.total) > 0) {
    const e = subjAgg.get("times-tables") || { name: "جدول الضرب", score: 0, total: 0, sessions: 0 };
    e.score += Number(tt.correct);
    e.total += Number(tt.total);
    e.sessions += Number(tt.n);
    subjAgg.set("times-tables", e);
  }
  const weakSubjects = [...subjAgg.values()]
    .filter((e) => e.total >= 4)
    .map((e) => ({ name: e.name, accuracy: Math.round((e.score / e.total) * 100), sessions: e.sessions, questions: e.total }))
    .sort((a, b) => a.accuracy - b.accuracy || b.questions - a.questions)
    .slice(0, 5);
  const weakUnits = [...unitAgg.values()]
    .filter((u) => u.total >= 4)
    .map((u) => ({
      folderId: u.folderId,
      unit: u.unit,
      subject: u.subject,
      accuracy: Math.round((u.score / u.total) * 100),
      sessions: u.sessions,
      questions: u.total,
    }))
    .sort((a, b) => a.accuracy - b.accuracy || b.questions - a.questions)
    .slice(0, 5);

  // --- weak / forgotten words
  const wordRows = db
    .prepare(
      `SELECT w.id, w.word, w.meaning_ar, w.emoji, w.folder_id,
              p.mastery_level, p.correct_count, p.wrong_count, p.next_review_at,
              (SELECT COUNT(*) FROM word_attempts a
                WHERE a.child_id = p.child_id AND a.word_id = p.word_id AND a.correct = 0 AND a.day >= ?) AS recent_wrong
       FROM word_progress p JOIN vocab_words w ON w.id = p.word_id
       WHERE p.child_id = ? AND p.wrong_count > 0`
    )
    .all(from, childId) as unknown as WeakWordRow[];
  const rankedWords = rankWeakWords(wordRows, nowIso, 12);
  const allRanked = rankWeakWords(wordRows, nowIso, Number.MAX_SAFE_INTEGER);
  const dueWords = (
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM word_progress WHERE child_id = ? AND next_review_at IS NOT NULL AND next_review_at <> '' AND next_review_at <= ?"
      )
      .get(childId, nowIso) as { n: number }
  ).n;

  // --- times tables weak points
  const factRows = db
    .prepare("SELECT a, b, attempts, wrong, review_stage, next_review_at FROM tt_facts WHERE child_id = ? AND wrong > 0")
    .all(childId) as unknown as WeakFactRow[];
  const progressRows = db
    .prepare("SELECT table_n, mastered, best_accuracy FROM tt_progress WHERE child_id = ?")
    .all(childId) as Array<{ table_n: number; mastered: number; best_accuracy: number }>;
  const rankedFacts = rankWeakFacts(factRows, nowIso, 12);
  const dueFacts = (
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM tt_facts WHERE child_id = ? AND review_stage > 0 AND next_review_at <> '' AND next_review_at <= ?"
      )
      .get(childId, nowIso) as { n: number }
  ).n;

  const focusPlan = buildFocusPlan(childId, rankedWords, rankedFacts, weakUnits);

  return {
    child: { id: child.id, name: child.name, avatar: child.avatar, gradeLevel: child.grade_level },
    range: { from, to: today, label: `آخر ٧ أيام: من ${from} إلى ${today}` },
    activity: {
      sessions: sessions.length,
      minutes,
      activeDays: activeDaySet.size,
      accuracy: pct(sessionScore + Number(tt.correct), sessionTotal + Number(tt.total)),
      xp: [...xpByDay.values()].reduce((s, v) => s + v, 0),
      tests: Number(tt.n) + Number(parentQuizzes) + Number(mockExams),
      timesTests: Number(tt.n),
      parentQuizzes: Number(parentQuizzes),
      mockExams: Number(mockExams),
      daily,
    },
    weakSubjects,
    weakUnits,
    weakWords: rankedWords.map((w) => ({
      id: w.id,
      word: w.word,
      meaning: w.meaning_ar,
      emoji: w.emoji || "📝",
      subject: subjectOf(w.folder_id)?.name || folderById.get(w.folder_id)?.name || "",
      wrong: w.wrong_count,
      correct: w.correct_count,
      recentWrong: w.recent_wrong,
      mastery: w.mastery_level,
      due: w.due,
      forgotten: w.forgotten,
    })),
    weakWordsTotal: allRanked.length,
    dueWords: Number(dueWords),
    forgottenWords: allRanked.filter((w) => w.forgotten).length,
    times: {
      weakFacts: rankedFacts.map((f) => ({
        a: f.a,
        b: f.b,
        answer: f.answer,
        attempts: f.attempts,
        wrong: f.wrong,
        errorRate: f.errorRate,
        due: f.due,
      })),
      weakTables: weakTablesFromFacts(factRows, progressRows).slice(0, 5),
      dueFacts: Number(dueFacts),
    },
    focus: focusPlan.counts,
    reviewOutlook: (() => {
      const o = getSpacedReviewOutlook(childId);
      return { dueToday: o.dueToday, dueTomorrow: o.dueTomorrow, dueThisWeek: o.dueThisWeek };
    })(),
  };
}

// ---------------------------------------------------------------- focused review

export type FocusItem =
  | { kind: "word"; id: string; word: string; meaning_ar: string; emoji: string; options: string[]; reason: string }
  | {
      kind: "question";
      id: string;
      question_type: string;
      prompt: string;
      options: string[];
      correct_answer: string;
      explanation_ar: string;
      folder_name: string;
      reason: string;
    }
  | { kind: "times"; id: string; a: number; b: number; options: number[]; correct_answer: number; reason: string };

export const FOCUS_REVIEW_SIZE = 15;

function focusCounts(items: FocusItem[]) {
  return {
    words: items.filter((i) => i.kind === "word").length,
    questions: items.filter((i) => i.kind === "question").length,
    times: items.filter((i) => i.kind === "times").length,
    total: items.length,
  };
}

/**
 * Build the focused session from the dashboard's weak points: weak words,
 * questions the child missed (item_reviews lapses) or from the weakest units,
 * and missed multiplication facts. Quotas redistribute when a kind is short.
 */
export function buildFocusPlan(
  childId: string,
  rankedWords?: WeakWord[],
  rankedFacts?: WeakFact[],
  weakUnits?: Array<{ folderId: string }>
): { items: FocusItem[]; counts: ReturnType<typeof focusCounts> } {
  ensureTimesSchema();
  ensureLearningSchema();
  const db = getDb();
  const nowIso = new Date().toISOString();
  const folders = visibleFolders(childId);
  const folderIds = folders.map((f) => f.id);
  const names = new Map(folders.map((f) => [f.id, f.name]));

  const words =
    rankedWords ??
    rankWeakWords(
      db
        .prepare(
          `SELECT w.id, w.word, w.meaning_ar, w.emoji, w.folder_id,
                  p.mastery_level, p.correct_count, p.wrong_count, p.next_review_at,
                  0 AS recent_wrong
           FROM word_progress p JOIN vocab_words w ON w.id = p.word_id
           WHERE p.child_id = ? AND p.wrong_count > 0`
        )
        .all(childId) as unknown as WeakWordRow[],
      nowIso,
      12
    );
  const facts =
    rankedFacts ??
    rankWeakFacts(
      db
        .prepare("SELECT a, b, attempts, wrong, review_stage, next_review_at FROM tt_facts WHERE child_id = ? AND wrong > 0")
        .all(childId) as unknown as WeakFactRow[],
      nowIso,
      12
    );

  const wordItems: FocusItem[] = words.slice(0, 8).map((w) => {
    const pool = folderIds.length
      ? (db
          .prepare(
            `SELECT DISTINCT meaning_ar FROM vocab_words
             WHERE folder_id IN (${placeholders(folderIds.length)}) AND id != ? AND meaning_ar != ?
             ORDER BY RANDOM() LIMIT 3`
          )
          .all(...folderIds, w.id, w.meaning_ar) as Array<{ meaning_ar: string }>)
      : [];
    return {
      kind: "word" as const,
      id: w.id,
      word: w.word,
      meaning_ar: w.meaning_ar,
      emoji: w.emoji || "📝",
      options: shuffle([w.meaning_ar, ...pool.map((r) => r.meaning_ar)]),
      reason: w.forgotten ? "كلمة قربت تتنسي" : "كلمة بيغلط فيها",
    };
  });

  // Questions: missed before (lapses) first, then from the weakest units.
  const questionItems: FocusItem[] = [];
  const seenQ = new Set<string>();
  const pushQuestions = (rows: Array<Record<string, unknown>>, reason: string) => {
    const pool = rows.map((r) => String(r.correct_answer || "")).filter(Boolean);
    for (const r of rows) {
      if (questionItems.length >= 8 || seenQ.has(String(r.id))) continue;
      const choice = ensureChoiceQuestion(
        {
          id: String(r.id),
          question_type: String(r.question_type),
          prompt: String(r.prompt),
          options: parseOptions(String(r.options_json || "[]")),
          correct_answer: String(r.correct_answer),
        },
        pool,
        `${childId}:focus:${String(r.id)}`
      );
      if (!choice) continue; // corrupt stored question: skip, never serve it
      seenQ.add(String(r.id));
      questionItems.push({
        kind: "question",
        id: String(r.id),
        question_type: choice.question_type,
        prompt: String(r.prompt),
        options: choice.options,
        correct_answer: String(r.correct_answer),
        explanation_ar: String(r.explanation_ar || ""),
        folder_name: names.get(String(r.folder_id)) || "",
        reason,
      });
    }
  };
  if (folderIds.length) {
    const missed = db
      .prepare(
        `SELECT q.id, q.folder_id, q.question_type, q.prompt, q.options_json, q.correct_answer, q.explanation_ar
         FROM item_reviews ir JOIN questions q ON q.id = ir.item_id
         WHERE ir.child_id = ? AND ir.item_type = 'question' AND (ir.lapses > 0 OR ir.last_result = 0)
           AND q.folder_id IN (${placeholders(folderIds.length)})
         ORDER BY ir.lapses DESC, ir.updated_at DESC LIMIT 12`
      )
      .all(childId, ...folderIds) as Array<Record<string, unknown>>;
    pushQuestions(missed, "سؤال غلط فيه قبل كده");

    const weakFolderIds = [
      ...new Set((weakUnits || []).flatMap((u) => descendantsOf(u.folderId, folders))),
    ].filter((id) => folderIds.includes(id));
    if (weakFolderIds.length && questionItems.length < 8) {
      const fromWeak = db
        .prepare(
          `SELECT id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar
           FROM questions WHERE folder_id IN (${placeholders(weakFolderIds.length)})
           ORDER BY RANDOM() LIMIT 12`
        )
        .all(...weakFolderIds) as Array<Record<string, unknown>>;
      pushQuestions(fromWeak, "من أضعف الوحدات");
    }
  }

  const timesItems: FocusItem[] = facts.slice(0, 6).map((f) => ({
    kind: "times" as const,
    id: `${f.a}x${f.b}`,
    a: f.a,
    b: f.b,
    options: timesOptions(f.a, f.b),
    correct_answer: f.a * f.b,
    reason: f.due ? "عملية ضرب معاد مراجعتها" : "عملية ضرب بيغلط فيها",
  }));

  // Quotas: words 6, questions 5, times 4 — then top up from whatever remains.
  const picked = interleaveFocus(
    [wordItems.slice(0, 6), questionItems.slice(0, 5), timesItems.slice(0, 4)],
    FOCUS_REVIEW_SIZE
  );
  if (picked.length < FOCUS_REVIEW_SIZE) {
    const used = new Set(picked.map((i) => `${i.kind}:${i.id}`));
    for (const extra of [...wordItems, ...questionItems, ...timesItems]) {
      if (picked.length >= FOCUS_REVIEW_SIZE) break;
      if (!used.has(`${extra.kind}:${extra.id}`)) picked.push(extra);
    }
  }
  return { items: picked, counts: focusCounts(picked) };
}

/** Record one focused-review answer through the existing per-kind recorders. */
export function recordFocusAnswer(
  childId: string,
  input: { kind: string; id: string; correct: boolean; a?: number; b?: number; given?: number | null }
): { ok: true } | { ok: false; error: string } {
  if (input.kind === "word") {
    if (!input.id) return { ok: false, error: "طلب غير صالح" };
    recordWordProgress(input.id, input.correct, "focus-review", childId);
    awardWordXp(childId, input.id, input.correct, "focus-review");
    return { ok: true };
  }
  if (input.kind === "question") {
    if (!input.id) return { ok: false, error: "طلب غير صالح" };
    recordItemReview(childId, "question", input.id, input.correct, "focus");
    return { ok: true };
  }
  if (input.kind === "times") {
    const graded = gradeAnswers([{ a: input.a, b: input.b, given: input.given ?? null, ms: 3000 }], 1);
    if (!graded) return { ok: false, error: "عملية ضرب غير صالحة" };
    // Deliberate: the parent picked these weak facts, so a correct answer
    // advances the spaced schedule even if the fact was not due yet.
    recordAnswers(childId, graded, { review: true, deliberate: true });
    return { ok: true };
  }
  return { ok: false, error: "طلب غير صالح" };
}

export function finishFocusReview(childId: string, score: number, total: number, durationSec: number): { xp: number } {
  if (!(total > 0)) return { xp: 0 };
  const session = recordPracticeSession({
    folder_id: null,
    child_id: childId,
    mode: "focus-review",
    score,
    total,
    stars_earned: score <= 0 ? 0 : score / total >= 0.9 ? 15 : score / total >= 0.7 ? 10 : 6,
    duration_sec: durationSec,
  });
  return { xp: awardSessionXp(childId, String(session.id), score, total) };
}
