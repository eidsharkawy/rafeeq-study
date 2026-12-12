import crypto from "node:crypto";
import { dayKey } from "./dates";
import { getChildById, getDb, getWeakWords } from "./db";
import { ensureEightIdeasSchema, getMistakeNotebook } from "./eight-ideas";
import { awardActivityXp, getDailyGoalConfig } from "./gamification";
import { isRightAnswer } from "./learn-shared";
import { descendantsOf, ensureLearningSchema, parseOptions, placeholders, recordItemReview, visibleFolders } from "./learning";
import { sendPushToFamily, todaySchedule } from "./next-ten";
import {
  ARABIC_READING_FALLBACK, addDaysKey, dailyMathCorrect, dailyMathProblem, isSaturday,
  masteryBand, mathLevelForGrade, monthKeyOf, monthlyGoalProgress, pickBedtimeFlashcards,
  saturdaySummary, saturdayWeekKey, scoreArabicReading, scoreWordSprint, smartReminderPlan,
  validateMonthlyGoal, weekdayOfDay, weeklyChildSummaryText, weakestSubject,
  type SubjectMastery,
} from "./ten-more-core";

/**
 * Next ten features — server side. Additive lazy tables only; existing data,
 * XP and progress are never rewritten. Friday is rest (no daily math, no
 * reminders, activity never counts on Friday).
 */

export const TEN_MORE_DDL = `
  CREATE TABLE IF NOT EXISTS saturday_tests (
    child_id TEXT NOT NULL, week_key TEXT NOT NULL,
    items_json TEXT NOT NULL, answers_json TEXT NOT NULL DEFAULT '{}',
    completed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, week_key)
  );
  CREATE TABLE IF NOT EXISTS arabic_reading_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, child_id TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '', target TEXT NOT NULL, heard TEXT NOT NULL DEFAULT '',
    score INTEGER NOT NULL DEFAULT 0, day TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS daily_math_attempts (
    child_id TEXT NOT NULL, day TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0, correct INTEGER NOT NULL DEFAULT 0,
    solved_at TEXT, PRIMARY KEY (child_id, day)
  );
  CREATE TABLE IF NOT EXISTS bedtime_flashcard_log (
    child_id TEXT NOT NULL, day TEXT NOT NULL,
    cards INTEGER NOT NULL DEFAULT 0, completed_at TEXT,
    PRIMARY KEY (child_id, day)
  );
  CREATE TABLE IF NOT EXISTS family_monthly_goals (
    parent_id TEXT NOT NULL, month_key TEXT NOT NULL,
    target INTEGER NOT NULL, reward TEXT NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY (parent_id, month_key)
  );
  CREATE TABLE IF NOT EXISTS word_sprint_sessions (
    id TEXT PRIMARY KEY, child_id TEXT NOT NULL, deck_json TEXT NOT NULL,
    started_at TEXT NOT NULL, finished_at TEXT, score INTEGER, answered INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_word_sprint_child ON word_sprint_sessions(child_id, finished_at);
  CREATE TABLE IF NOT EXISTS smart_reminder_settings (
    child_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1,
    lead_min INTEGER NOT NULL DEFAULT 15, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS smart_reminder_log (
    child_id TEXT NOT NULL, day TEXT NOT NULL, window_start TEXT NOT NULL,
    sent_at TEXT NOT NULL, PRIMARY KEY (child_id, day, window_start)
  );
`;

let schemaReady = false;
export function ensureTenMoreSchema() {
  if (schemaReady) return;
  ensureLearningSchema();
  ensureEightIdeasSchema();
  getDb().exec(TEN_MORE_DDL);
  schemaReady = true;
}
function db() { ensureTenMoreSchema(); return getDb(); }
const nowIso = () => new Date().toISOString();

interface Kid { id: string; name: string; avatar: string; color: string; grade_level: string }
function kidsOf(parentId: string): Kid[] {
  return db().prepare(
    "SELECT id, name, avatar, color, grade_level FROM children WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC"
  ).all(parentId) as unknown as Kid[];
}
function parentIdOf(childId: string): string {
  const row = db().prepare("SELECT parent_id FROM children WHERE id = ?").get(childId) as { parent_id: string } | undefined;
  return row?.parent_id || "";
}

/** Answered/correct from real activity sources; Friday never counts. */
function activityBetween(childId: string, fromDay: string, toDay: string) {
  const fromIso = new Date(`${fromDay}T00:00:00+03:00`).toISOString();
  const toIso = new Date(`${toDay}T23:59:59+03:00`).toISOString();
  let answered = 0, correct = 0;
  const days = new Set<string>();
  const add = (iso: string, total: number, score: number) => {
    if (!iso || total <= 0) return;
    const day = dayKey(Date.parse(iso));
    if (day < fromDay || day > toDay || weekdayOfDay(day) === 5) return;
    answered += total;
    correct += Math.min(total, Math.max(0, score));
    days.add(day);
  };
  for (const s of db().prepare(
    "SELECT score, total, created_at FROM practice_sessions WHERE child_id = ? AND total > 0 AND created_at >= ? AND created_at <= ?"
  ).all(childId, fromIso, toIso) as Array<{ score: number; total: number; created_at: string }>) add(s.created_at, s.total, s.score);
  try {
    for (const c of db().prepare(
      "SELECT score, total, completed_at FROM challenge_entries WHERE child_id = ? AND completed_at IS NOT NULL AND total > 0 AND completed_at >= ? AND completed_at <= ?"
    ).all(childId, fromIso, toIso) as Array<{ score: number; total: number; completed_at: string }>) add(c.completed_at, c.total, c.score);
  } catch { /* challenge tables may not exist */ }
  try {
    for (const t of db().prepare(
      "SELECT correct, total, created_at FROM tt_tests WHERE child_id = ? AND total > 0 AND created_at >= ? AND created_at <= ?"
    ).all(childId, fromIso, toIso) as Array<{ correct: number; total: number; created_at: string }>) add(t.created_at, t.total, t.correct);
  } catch { /* times tables may not exist */ }
  return { answered, correct, activeDays: days.size };
}

// ------------------------------------------- 1 Saturday mistake test
interface SaturdayItem {
  question_id: string; subject_name: string; lesson_name: string;
  question: { id: string; question_type: string; prompt: string; options: string[] };
  correct_answer: string; explanation_ar: string;
}
type SaturdayAnswers = Record<string, { answer: string; correct: boolean }>;

function saturdayRow(childId: string, weekKey: string) {
  return db().prepare(
    "SELECT items_json, answers_json, completed_at FROM saturday_tests WHERE child_id = ? AND week_key = ?"
  ).get(childId, weekKey) as { items_json: string; answers_json: string; completed_at: string | null } | undefined;
}

/**
 * This week's Saturday test: up to 8 questions from the mistake notebook
 * that were wrong during the week (Sat–Thu) or are still open. The snapshot
 * is built on first open ON SATURDAY (a weekday peek never freezes it);
 * other days only report status + last result.
 */
export function saturdayTestState(childId: string, today = dayKey(), start = false) {
  const weekKey = saturdayWeekKey(today);
  const saturday = isSaturday(today);
  let row = saturdayRow(childId, weekKey);
  if (!row && saturday && start) {
    const notebook = getMistakeNotebook(childId);
    const weekStartIso = new Date(`${weekKey}T00:00:00+03:00`).toISOString();
    const wrongAt = new Map(
      (db().prepare("SELECT question_id, last_wrong_at FROM mistake_notebook WHERE child_id = ?").all(childId) as Array<{ question_id: string; last_wrong_at: string | null }>)
        .map((r) => [r.question_id, r.last_wrong_at])
    );
    const pool = [...notebook.open, ...notebook.mastered.filter((i) => {
      const at = wrongAt.get(i.question_id);
      return Boolean(at && at >= weekStartIso);
    })];
    const items: SaturdayItem[] = pool.slice(0, 8).map((i) => ({
      question_id: i.question_id, subject_name: i.subject_name, lesson_name: i.lesson_name,
      question: i.question, correct_answer: i.correct_answer, explanation_ar: i.explanation_ar,
    }));
    if (items.length) {
      db().prepare(
        "INSERT OR IGNORE INTO saturday_tests (child_id, week_key, items_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
      ).run(childId, weekKey, JSON.stringify(items), nowIso(), nowIso());
      row = saturdayRow(childId, weekKey);
    }
  }
  const items = row ? (JSON.parse(row.items_json) as SaturdayItem[]) : [];
  const answers = row ? (JSON.parse(row.answers_json) as SaturdayAnswers) : {};
  const results = items.filter((i) => answers[i.question_id]).map((i) => ({
    subject_name: i.subject_name, correct: answers[i.question_id].correct,
  }));
  const notebook = getMistakeNotebook(childId);
  return {
    weekKey, isSaturday: saturday, started: Boolean(row),
    available: notebook.openCount,
    completed: Boolean(row?.completed_at),
    summary: saturdaySummary(results),
    items: items.map((i) => ({
      question_id: i.question_id, subject_name: i.subject_name, lesson_name: i.lesson_name,
      question: i.question,
      answered: Boolean(answers[i.question_id]),
      correct: answers[i.question_id] ? answers[i.question_id].correct : null,
      correct_answer: answers[i.question_id] ? i.correct_answer : null,
      explanation_ar: answers[i.question_id] ? i.explanation_ar : null,
    })),
  };
}

export function answerSaturdayTest(childId: string, questionId: string, answer: string, today = dayKey()) {
  const weekKey = saturdayWeekKey(today);
  const row = saturdayRow(childId, weekKey);
  if (!row) return { ok: false as const, error: "اختبار السبت لسه ما بدأش" };
  const items = JSON.parse(row.items_json) as SaturdayItem[];
  const item = items.find((i) => i.question_id === questionId);
  if (!item) return { ok: false as const, error: "السؤال مش في اختبار الأسبوع ده" };
  const answers = JSON.parse(row.answers_json) as SaturdayAnswers;
  if (answers[questionId]) return { ok: true as const, ...saturdayTestState(childId, today) };
  const correct = isRightAnswer(String(answer || ""), item.correct_answer);
  answers[questionId] = { answer: String(answer || "").slice(0, 300), correct };
  const done = items.every((i) => answers[i.question_id]);
  db().prepare(
    "UPDATE saturday_tests SET answers_json = ?, completed_at = ?, updated_at = ? WHERE child_id = ? AND week_key = ?"
  ).run(JSON.stringify(answers), done ? nowIso() : null, nowIso(), childId, weekKey);
  // Feed the notebook like every other answer (two correct in a row master it).
  recordItemReview(childId, "question", questionId, correct, "saturday-test");
  if (done) awardActivityXp(childId, "saturday-test", 10, weekKey, 10);
  return { ok: true as const, correct, ...saturdayTestState(childId, today) };
}

/** Parent view: latest Saturday result per child («اتحسن في إيه ولسه بيغلط في إيه»). */
export function saturdayParentView(parentId: string, today = dayKey()) {
  return kidsOf(parentId).map((kid) => {
    const row = db().prepare(
      "SELECT week_key, items_json, answers_json, completed_at FROM saturday_tests WHERE child_id = ? ORDER BY week_key DESC LIMIT 1"
    ).get(kid.id) as { week_key: string; items_json: string; answers_json: string; completed_at: string | null } | undefined;
    if (!row) return { child: kid, weekKey: saturdayWeekKey(today), started: false, completed: false, summary: saturdaySummary([]) };
    const items = JSON.parse(row.items_json) as SaturdayItem[];
    const answers = JSON.parse(row.answers_json) as SaturdayAnswers;
    const results = items.filter((i) => answers[i.question_id]).map((i) => ({
      subject_name: i.subject_name, correct: answers[i.question_id].correct,
    }));
    return { child: kid, weekKey: row.week_key, started: true, completed: Boolean(row.completed_at), summary: saturdaySummary(results) };
  });
}

// ------------------------------------------------ 2 Arabic reading aloud
/** Arabic passages from the child's own lessons; vocalized fallback only if none. */
export function arabicReadingDeck(childId: string) {
  const folders = visibleFolders(childId);
  const arabicIds = folders.filter((f) => f.subject_type === "arabic").map((f) => f.id);
  const ids = [...new Set(arabicIds.flatMap((id) => descendantsOf(id, folders)))];
  const passages: Array<{ title: string; text: string; source: "lesson" | "fallback" }> = [];
  const seen = new Set<string>();
  const push = (title: string, text: string) => {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    // Arabic-heavy, readable length, not a question prompt.
    const arabic = (clean.match(/[\u0621-\u064A]/g) || []).length;
    if (clean.length < 25 || clean.length > 220 || arabic < clean.length * 0.6) return;
    if (/[؟?]\s*$/.test(clean) || seen.has(clean)) return;
    seen.add(clean);
    passages.push({ title, text: clean, source: "lesson" });
  };
  if (ids.length) {
    const byId = new Map(folders.map((f) => [f.id, f.name]));
    for (const r of db().prepare(
      `SELECT folder_id, front, back FROM study_cards WHERE folder_id IN (${placeholders(ids.length)}) ORDER BY created_at DESC LIMIT 60`
    ).all(...ids) as Array<{ folder_id: string; front: string; back: string }>) {
      push(byId.get(r.folder_id) || "درس عربي", r.back);
      push(byId.get(r.folder_id) || "درس عربي", r.front);
      if (passages.length >= 10) break;
    }
  }
  const today = db().prepare(
    "SELECT COUNT(*) AS n, COALESCE(AVG(score),0) AS avg FROM arabic_reading_attempts WHERE child_id = ? AND day = ?"
  ).get(childId, dayKey()) as { n: number; avg: number };
  return {
    passages: passages.length ? passages.slice(0, 10) : ARABIC_READING_FALLBACK.map((p) => ({ ...p, source: "fallback" as const })),
    fromLessons: passages.length > 0,
    todayAttempts: Number(today.n), todayAvg: Math.round(Number(today.avg)),
  };
}

export function recordArabicReading(childId: string, input: { title: string; target: string; heard: string }) {
  const target = String(input.target || "").slice(0, 300);
  const result = scoreArabicReading(target, String(input.heard || "").slice(0, 400));
  db().prepare(
    "INSERT INTO arabic_reading_attempts (child_id, title, target, heard, score, day, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(childId, String(input.title || "").slice(0, 120), target, result.heard, result.score, dayKey(), nowIso());
  if (result.score >= 60) awardActivityXp(childId, "arabic-reading", result.score >= 90 ? 5 : 3, dayKey(), 15);
  return result;
}

// ------------------------------------------------------ 3 daily life math
export function dailyMathState(childId: string, today = dayKey()) {
  if (weekdayOfDay(today) === 5) return { friday: true as const, day: today };
  const child = getChildById(childId);
  const problem = dailyMathProblem(`${childId}:${today}`, mathLevelForGrade(child?.grade_level || ""));
  const row = db().prepare(
    "SELECT attempts, correct FROM daily_math_attempts WHERE child_id = ? AND day = ?"
  ).get(childId, today) as { attempts: number; correct: number } | undefined;
  return {
    friday: false as const, day: today,
    kind: problem.kind, kindLabel: problem.kindLabel, text: problem.text,
    hint: problem.hint, unit: problem.unit,
    attempts: Number(row?.attempts || 0), solved: Boolean(row?.correct),
    // Answer + explanation revealed only after solving (or 3 wrong tries).
    ...(row?.correct || Number(row?.attempts || 0) >= 3
      ? { answer: problem.answer, explanation: problem.explanation } : {}),
  };
}
export function answerDailyMath(childId: string, given: number, today = dayKey()) {
  if (weekdayOfDay(today) === 5) return { ok: false as const, error: "الجمعة إجازة — مسألة جديدة بكرة" };
  const child = getChildById(childId);
  const problem = dailyMathProblem(`${childId}:${today}`, mathLevelForGrade(child?.grade_level || ""));
  const correct = dailyMathCorrect(problem, Number(given));
  const row = db().prepare(
    "SELECT attempts, correct FROM daily_math_attempts WHERE child_id = ? AND day = ?"
  ).get(childId, today) as { attempts: number; correct: number } | undefined;
  const attempts = Number(row?.attempts || 0) + 1;
  const solved = Boolean(row?.correct) || correct;
  db().prepare(
    `INSERT INTO daily_math_attempts (child_id, day, attempts, correct, solved_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(child_id, day) DO UPDATE SET attempts = excluded.attempts, correct = excluded.correct,
       solved_at = COALESCE(daily_math_attempts.solved_at, excluded.solved_at)`
  ).run(childId, today, attempts, solved ? 1 : 0, correct ? nowIso() : null);
  if (correct && !row?.correct) awardActivityXp(childId, "daily-math", attempts === 1 ? 8 : 5, today, 8);
  return {
    ok: true as const, correct, attempts, solved,
    ...(solved || attempts >= 3 ? { answer: problem.answer, explanation: problem.explanation } : {}),
  };
}

// -------------------------------------------- 4 bedtime voice flashcards
export function bedtimeFlashcards(childId: string, today = dayKey()) {
  const weak = getWeakWords(30, childId).map((w) => ({
    word_id: w.id, word: w.word, meaning_ar: w.meaning_ar, emoji: w.emoji || "",
  }));
  const cards = pickBedtimeFlashcards(weak, 8);
  const row = db().prepare(
    "SELECT cards, completed_at FROM bedtime_flashcard_log WHERE child_id = ? AND day = ?"
  ).get(childId, today) as { cards: number; completed_at: string | null } | undefined;
  return { day: today, cards, doneToday: Boolean(row?.completed_at) };
}
export function completeBedtimeFlashcards(childId: string, cards: number, today = dayKey()) {
  const n = Math.max(0, Math.min(20, Math.round(Number(cards) || 0)));
  const row = db().prepare(
    "SELECT completed_at FROM bedtime_flashcard_log WHERE child_id = ? AND day = ?"
  ).get(childId, today) as { completed_at: string | null } | undefined;
  db().prepare(
    `INSERT INTO bedtime_flashcard_log (child_id, day, cards, completed_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(child_id, day) DO UPDATE SET cards = excluded.cards,
       completed_at = COALESCE(bedtime_flashcard_log.completed_at, excluded.completed_at)`
  ).run(childId, today, n, nowIso());
  if (!row?.completed_at && n > 0) awardActivityXp(childId, "bedtime-flashcards", 5, today, 5);
  return { ok: true as const };
}

// ------------------------------------------------ 5 monthly family goal
export function familyMonthlyGoal(parentId: string, today = dayKey()) {
  const month = monthKeyOf(today);
  const row = db().prepare(
    "SELECT target, reward FROM family_monthly_goals WHERE parent_id = ? AND month_key = ?"
  ).get(parentId, month) as { target: number; reward: string } | undefined;
  const kids = kidsOf(parentId);
  const perChild = kids.map((kid) => ({
    child: kid,
    answered: activityBetween(kid.id, `${month}-01`, today).answered,
  }));
  const answered = perChild.reduce((s, k) => s + k.answered, 0);
  return {
    month, configured: Boolean(row),
    target: row?.target ?? 0, reward: row?.reward ?? "",
    perChild,
    progress: monthlyGoalProgress(answered, row?.target ?? 0),
  };
}
export function setFamilyMonthlyGoal(parentId: string, target: unknown, reward: unknown, today = dayKey()) {
  const valid = validateMonthlyGoal(target, reward);
  if (!valid.ok) return { ok: false as const, error: valid.error };
  db().prepare(
    `INSERT INTO family_monthly_goals (parent_id, month_key, target, reward, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(parent_id, month_key) DO UPDATE SET target = excluded.target, reward = excluded.reward, updated_at = excluded.updated_at`
  ).run(parentId, monthKeyOf(today), valid.target, valid.reward, nowIso());
  return { ok: true as const, ...familyMonthlyGoal(parentId, today) };
}

// ----------------------------------------------------- 6 mastery map
export function subjectMasteryMap(childId: string): { subjects: SubjectMastery[]; weakest: SubjectMastery | null } {
  const folders = visibleFolders(childId);
  const subjects = folders.filter((f) => f.kind === "subject");
  const out: SubjectMastery[] = subjects.map((subject) => {
    const ids = descendantsOf(subject.id, folders);
    const ph = placeholders(ids.length);
    const count = (sql: string, ...params: unknown[]) =>
      Number((db().prepare(sql).get(...(params as never[])) as { n: number }).n);
    const totalQ = count(`SELECT COUNT(*) AS n FROM questions WHERE folder_id IN (${ph})`, ...ids);
    const totalC = count(`SELECT COUNT(*) AS n FROM study_cards WHERE folder_id IN (${ph})`, ...ids);
    const totalW = count(`SELECT COUNT(*) AS n FROM vocab_words WHERE folder_id IN (${ph})`, ...ids);
    let attempted = 0, mastered = 0;
    try {
      const q = db().prepare(
        `SELECT COUNT(*) AS attempted, COALESCE(SUM(last_result),0) AS mastered
         FROM item_reviews ir JOIN questions qq ON qq.id = ir.item_id
         WHERE ir.child_id = ? AND ir.item_type = 'question' AND qq.folder_id IN (${ph})`
      ).get(childId, ...ids) as { attempted: number; mastered: number };
      attempted += Number(q.attempted); mastered += Number(q.mastered);
      const c = db().prepare(
        `SELECT COUNT(*) AS attempted, COALESCE(SUM(last_result),0) AS mastered
         FROM item_reviews ir JOIN study_cards cc ON cc.id = ir.item_id
         WHERE ir.child_id = ? AND ir.item_type = 'card' AND cc.folder_id IN (${ph})`
      ).get(childId, ...ids) as { attempted: number; mastered: number };
      attempted += Number(c.attempted); mastered += Number(c.mastered);
    } catch { /* item_reviews may not exist yet */ }
    try {
      const w = db().prepare(
        `SELECT COUNT(*) AS attempted, COALESCE(SUM(CASE WHEN mastery_level >= 3 THEN 1 ELSE 0 END),0) AS mastered
         FROM word_progress wp JOIN vocab_words vw ON vw.id = wp.word_id
         WHERE wp.child_id = ? AND vw.folder_id IN (${ph})`
      ).get(childId, ...ids) as { attempted: number; mastered: number };
      attempted += Number(w.attempted); mastered += Number(w.mastered);
    } catch { /* word_progress may not exist yet */ }
    const pct = attempted > 0 ? Math.round((mastered / attempted) * 100) : 0;
    return {
      subject_id: subject.id, subject_name: subject.name, subject_type: subject.subject_type,
      total: totalQ + totalC + totalW, attempted, mastered, pct, band: masteryBand(pct, attempted),
    };
  }).filter((s) => s.total > 0);
  const sorted = [...out].sort((a, b) => a.pct - b.pct);
  return { subjects: sorted, weakest: weakestSubject(out) };
}

// ------------------------------------------ 8 smart schedule reminder
export function smartReminderState(childId: string, now = new Date()) {
  const today = dayKey(now);
  const setting = db().prepare(
    "SELECT enabled, lead_min FROM smart_reminder_settings WHERE child_id = ?"
  ).get(childId) as { enabled: number; lead_min: number } | undefined;
  const enabled = setting ? setting.enabled === 1 : true;
  const leadMin = setting?.lead_min ?? 15;
  const schedule = todaySchedule(childId, today);
  // Riyadh local minutes now.
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const nowMinutes = Number(parts.find((p) => p.type === "hour")?.value || 0) * 60 + Number(parts.find((p) => p.type === "minute")?.value || 0);
  const plan = smartReminderPlan(schedule.windows, nowMinutes, weekdayOfDay(today), leadMin);
  const sent = plan.windowStart
    ? Boolean(db().prepare("SELECT 1 AS x FROM smart_reminder_log WHERE child_id = ? AND day = ? AND window_start = ?").get(childId, today, plan.windowStart))
    : false;
  return { enabled, leadMin, day: today, windows: schedule.windows, plan, alreadySent: sent };
}
export function setSmartReminder(childId: string, enabled: boolean, leadMin: number) {
  const lead = [5, 10, 15, 30].includes(Math.round(leadMin)) ? Math.round(leadMin) : 15;
  db().prepare(
    `INSERT INTO smart_reminder_settings (child_id, enabled, lead_min, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(child_id) DO UPDATE SET enabled = excluded.enabled, lead_min = excluded.lead_min, updated_at = excluded.updated_at`
  ).run(childId, enabled ? 1 : 0, lead, nowIso());
  return { ok: true as const, ...smartReminderState(childId) };
}
/**
 * Send due smart reminders (cron endpoint or parent button). One push per
 * child per study window per day, to the family's subscribed devices.
 * Automatic sending needs an external scheduler hitting /api/push/smart
 * with the PUSH_CRON_SECRET header — no secret is created or exposed here.
 */
export async function sendSmartReminders(parentId?: string, now = new Date()) {
  const today = dayKey(now);
  if (weekdayOfDay(today) === 5) return { skipped: "friday" as const, checked: 0, sent: 0 };
  const parents = parentId
    ? [{ id: parentId }]
    : db().prepare("SELECT DISTINCT parent_id AS id FROM push_subscriptions WHERE parent_id != ''").all() as Array<{ id: string }>;
  let checked = 0, sent = 0;
  for (const p of parents) {
    for (const kid of kidsOf(p.id)) {
      checked++;
      const state = smartReminderState(kid.id, now);
      if (!state.enabled || !state.plan.dueNow || !state.plan.windowStart || state.alreadySent) continue;
      // Claim first so concurrent cron ticks cannot double-send.
      const claim = db().prepare(
        "INSERT OR IGNORE INTO smart_reminder_log (child_id, day, window_start, sent_at) VALUES (?, ?, ?, ?)"
      ).run(kid.id, today, state.plan.windowStart, nowIso());
      if (!Number(claim.changes)) continue;
      const res = await sendPushToFamily(p.id, {
        title: "رفيق المذاكرة",
        body: `${kid.name}، وقت مذاكرتك المقترح ${state.plan.windowStart} قرب 📚 يلا نبدأ؟`,
        url: "/",
      });
      sent += res.sent;
    }
  }
  return { skipped: null, checked, sent };
}

// ------------------------------------------------ 9 one-minute word sprint
export function wordSprintRecord(childId: string): number {
  const row = db().prepare(
    "SELECT COALESCE(MAX(score),0) AS best FROM word_sprint_sessions WHERE child_id = ? AND finished_at IS NOT NULL"
  ).get(childId) as { best: number };
  return Number(row.best);
}
export function startWordSprint(childId: string) {
  const weak = getWeakWords(60, childId);
  const folderIds = visibleFolders(childId).map((f) => f.id);
  const extra = weak.length >= 10 || !folderIds.length ? [] : db().prepare(
    `SELECT w.id, w.word, w.meaning_ar, w.emoji FROM vocab_words w
     WHERE w.folder_id IN (${placeholders(folderIds.length)})
     ORDER BY w.created_at DESC LIMIT 60`
  ).all(...folderIds) as Array<{ id: string; word: string; meaning_ar: string; emoji: string }>;
  const pool = [...weak, ...extra];
  const seen = new Set<string>();
  const words: Array<{ word_id: string; word: string; meaning_ar: string; emoji: string }> = [];
  for (const w of pool) {
    if (seen.has(w.id) || !/^[A-Za-z][A-Za-z' -]*$/.test(w.word.trim())) continue;
    seen.add(w.id);
    words.push({ word_id: w.id, word: w.word.trim(), meaning_ar: w.meaning_ar, emoji: w.emoji || "" });
    if (words.length >= 40) break;
  }
  if (words.length < 6) return { ok: false as const, error: "لسه مفيش كلمات إنجليزي كفاية للتحدي — ذاكر كلمات جديدة الأول" };
  const meanings = [...new Set(words.map((w) => w.meaning_ar))];
  const deck = words.map((w, i) => {
    const distractors = meanings.filter((m) => m !== w.meaning_ar)
      .filter((_, k) => (k + i) % 2 === 0).slice(0, 3);
    const options = [w.meaning_ar, ...distractors];
    const rot = i % options.length;
    return { word_id: w.word_id, word: w.word, emoji: w.emoji, options: [...options.slice(rot), ...options.slice(0, rot)] };
  });
  const id = crypto.randomUUID();
  db().prepare(
    "INSERT INTO word_sprint_sessions (id, child_id, deck_json, started_at) VALUES (?, ?, ?, ?)"
  ).run(id, childId, JSON.stringify(words.map((w) => ({ word_id: w.word_id, meaning_ar: w.meaning_ar }))), nowIso());
  return { ok: true as const, sessionId: id, seconds: 60, record: wordSprintRecord(childId), deck };
}
export function finishWordSprint(childId: string, sessionId: string, answers: Array<{ word_id: string; meaning_ar: string }>) {
  const row = db().prepare(
    "SELECT deck_json, started_at, finished_at, score FROM word_sprint_sessions WHERE id = ? AND child_id = ?"
  ).get(sessionId, childId) as { deck_json: string; started_at: string; finished_at: string | null; score: number | null } | undefined;
  if (!row) return { ok: false as const, error: "جلسة التحدي مش موجودة" };
  if (row.finished_at) return { ok: false as const, error: "التحدي ده اتسجل قبل كده — ابدأ تحدي جديد" };
  const elapsedSec = (Date.now() - Date.parse(row.started_at)) / 1000;
  if (elapsedSec > 90) return { ok: false as const, error: "الوقت خلص من بدري — ابدأ تحدي جديد" };
  const deck = JSON.parse(row.deck_json) as Array<{ word_id: string; meaning_ar: string }>;
  const { correct, answered } = scoreWordSprint(deck, Array.isArray(answers) ? answers : []);
  const previousRecord = wordSprintRecord(childId);
  db().prepare(
    "UPDATE word_sprint_sessions SET finished_at = ?, score = ?, answered = ? WHERE id = ?"
  ).run(nowIso(), correct, answered, sessionId);
  if (correct > 0) awardActivityXp(childId, "word-sprint", Math.min(10, correct), dayKey(), 20);
  return {
    ok: true as const, correct, answered, previousRecord,
    record: Math.max(previousRecord, correct), newRecord: correct > previousRecord && previousRecord > 0,
  };
}

/** تقييم إجابة واحدة في تحدي الدقيقة دون كشف الإجابة الصحيحة للعميل. */
export function checkWordSprintAnswer(
  childId: string,
  sessionId: string,
  wordId: string,
  meaningAr: string
) {
  const row = db().prepare(
    "SELECT deck_json, finished_at FROM word_sprint_sessions WHERE id = ? AND child_id = ?"
  ).get(sessionId, childId) as { deck_json: string; finished_at: string | null } | undefined;
  if (!row || row.finished_at) return { ok: false as const, error: "جلسة التحدي غير متاحة" };
  const deck = JSON.parse(row.deck_json) as Array<{ word_id: string; meaning_ar: string }>;
  const entry = deck.find((d) => d.word_id === wordId);
  if (!entry) return { ok: false as const, error: "الكلمة مش موجودة في الجلسة" };
  return {
    ok: true as const,
    correct: String(meaningAr || "").trim() === entry.meaning_ar.trim(),
  };
}

// ----------------------------------------- 10 weekly voice summary (child)
export function weeklyChildSummary(childId: string, today = dayKey()) {
  const weekKey = saturdayWeekKey(today);
  const from = addDaysKey(weekKey, -7);
  const to = addDaysKey(weekKey, -1); // last full Sat–Thu week (Fri excluded in activity)
  const child = getChildById(childId);
  const stats = activityBetween(childId, from, to);
  // Best subject this week from item reviews joined to subjects.
  const folders = visibleFolders(childId);
  const subjectOf = new Map<string, string>();
  for (const f of folders) {
    let cur: typeof f | undefined = f;
    let guard = 0;
    while (cur && guard++ < 20 && cur.kind !== "subject") cur = folders.find((x) => x.id === cur!.parent_id);
    if (cur) subjectOf.set(f.id, cur.name);
  }
  const perSubject = new Map<string, { correct: number; answered: number }>();
  try {
    const rows = db().prepare(
      `SELECT q.folder_id, ir.last_result FROM item_reviews ir JOIN questions q ON q.id = ir.item_id
       WHERE ir.child_id = ? AND ir.item_type = 'question' AND ir.updated_at >= ? AND ir.updated_at < ?`
    ).all(childId, new Date(`${from}T00:00:00+03:00`).toISOString(), new Date(`${addDaysKey(to, 1)}T00:00:00+03:00`).toISOString()) as Array<{ folder_id: string; last_result: number }>;
    for (const r of rows) {
      const name = subjectOf.get(r.folder_id);
      if (!name) continue;
      const s = perSubject.get(name) || { correct: 0, answered: 0 };
      s.answered++;
      if (r.last_result) s.correct++;
      perSubject.set(name, s);
    }
  } catch { /* item_reviews may not exist yet */ }
  const bestSubject = [...perSubject.entries()]
    .map(([name, s]) => ({ name, ...s }))
    .sort((a, b) => b.correct - a.correct || b.answered - a.answered)[0] || null;
  const mastery = subjectMasteryMap(childId);
  let masteredMistakes = 0;
  try {
    const row = db().prepare(
      "SELECT COUNT(*) AS n FROM mistake_notebook WHERE child_id = ? AND mastered_at >= ? AND mastered_at < ?"
    ).get(childId, new Date(`${from}T00:00:00+03:00`).toISOString(), new Date(`${addDaysKey(to, 1)}T00:00:00+03:00`).toISOString()) as { n: number };
    masteredMistakes = Number(row.n);
  } catch { /* notebook may not exist yet */ }
  const text = weeklyChildSummaryText({
    childName: child?.name || "بطل",
    answered: stats.answered, correct: stats.correct, activeDays: stats.activeDays,
    bestSubject,
    weakestSubject: mastery.weakest && mastery.weakest.attempted > 0
      ? { name: mastery.weakest.subject_name, pct: mastery.weakest.pct } : null,
    masteredMistakes,
    dailyGoal: getDailyGoalConfig(childId).questionsGoal,
  });
  return { weekFrom: from, weekTo: to, stats, ...text };
}

/** Everything the home cards need in one peek (no snapshots created). */
export function tenMoreHomePeek(childId: string, today = dayKey()) {
  const parentId = parentIdOf(childId);
  return {
    saturday: saturdayTestState(childId, today, false),
    dailyMath: dailyMathState(childId, today),
    familyMonthly: parentId ? familyMonthlyGoal(parentId, today) : null,
    mastery: subjectMasteryMap(childId),
    weeklySummary: weeklyChildSummary(childId, today),
    sprintRecord: wordSprintRecord(childId),
    smartReminder: smartReminderState(childId),
  };
}

export { parseOptions };
