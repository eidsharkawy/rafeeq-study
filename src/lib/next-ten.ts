import crypto from "node:crypto";
import { dayKey } from "./dates";
import { getChildById, getDb, getWeakWords, recordWordProgress } from "./db";
import { awardActivityXp, awardWordXp, getDailyGoalConfig, getGamificationSummary } from "./gamification";
import { descendantsOf, ensureLearningSchema, placeholders, visibleFolders } from "./learning";
import {
  assistantSafetyCheck, buildAssistantPrompt, coinBalance, duelCode, duelWinner,
  honorHighlights, journeyStations, lessonFallbackAnswer, parseAssistantAnswer,
  scorePronunciationText, seasonKey, seasonMissions, seasonPoints, solveMathProblem,
  STORE_ITEMS, studyWindows, validateScheduleBlock,
  type AssistantAnswer, type ScheduleBlock, type SeasonStats,
} from "./next-ten-core";
import { getOrCreateVapidKeys, sendWebPush } from "./push-server";
import { competitionActivityForMany } from "./competition-activity";
import { competitionDays, scoreChildWeek } from "./sibling-competition-core";
import { rankFamily } from "./family-challenge-core";
import { isFemaleHonorChild } from "./wow-core";

/**
 * Ten new features — server side. Additive lazy tables only; existing data,
 * XP and progress are never rewritten. Friday never counts in seasons/honor.
 */

export const NEXT_TEN_DDL = `
  CREATE TABLE IF NOT EXISTS assistant_settings (
    child_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS assistant_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, child_id TEXT NOT NULL, folder_id TEXT NOT NULL DEFAULT '',
    lesson_name TEXT NOT NULL DEFAULT '', question TEXT NOT NULL, answer_json TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_assistant_log_child ON assistant_log(child_id, id DESC);
  CREATE TABLE IF NOT EXISTS pronunciation_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, child_id TEXT NOT NULL, word_id TEXT NOT NULL DEFAULT '',
    target TEXT NOT NULL, heard TEXT NOT NULL DEFAULT '', score INTEGER NOT NULL DEFAULT 0,
    day TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS math_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, child_id TEXT NOT NULL, problem TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT '', solved INTEGER NOT NULL DEFAULT 0, day TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS store_purchases (
    child_id TEXT NOT NULL, item_id TEXT NOT NULL, price INTEGER NOT NULL, bought_at TEXT NOT NULL,
    PRIMARY KEY (child_id, item_id)
  );
  CREATE TABLE IF NOT EXISTS store_equipped (
    child_id TEXT NOT NULL, slot TEXT NOT NULL, item_id TEXT NOT NULL,
    PRIMARY KEY (child_id, slot)
  );
  CREATE TABLE IF NOT EXISTS child_schedule (
    id TEXT PRIMARY KEY, child_id TEXT NOT NULL, weekday INTEGER NOT NULL, title TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'other', start TEXT NOT NULL, end TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_schedule_child ON child_schedule(child_id, weekday, start);
  CREATE TABLE IF NOT EXISTS push_subscriptions (
    endpoint TEXT PRIMARY KEY, parent_id TEXT NOT NULL DEFAULT '', child_id TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'child', p256dh TEXT NOT NULL, auth TEXT NOT NULL,
    created_at TEXT NOT NULL, last_sent_at TEXT
  );
  CREATE TABLE IF NOT EXISTS duel_rooms (
    id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, parent_id TEXT NOT NULL,
    host_child_id TEXT NOT NULL, guest_child_id TEXT, subject_name TEXT NOT NULL DEFAULT '',
    questions_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'waiting',
    host_result_json TEXT, guest_result_json TEXT, created_at TEXT NOT NULL, finished_at TEXT
  );
`;

let schemaReady = false;
export function ensureNextTenSchema() {
  if (schemaReady) return;
  ensureLearningSchema();
  getDb().exec(NEXT_TEN_DDL);
  schemaReady = true;
}
function db() { ensureNextTenSchema(); return getDb(); }
const nowIso = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

interface Kid { id: string; name: string; avatar: string; color: string; grade_level: string; daily_goal_questions?: number | null }
function kidsOf(parentId: string): Kid[] {
  return db().prepare(
    "SELECT id, name, avatar, color, grade_level, daily_goal_questions FROM children WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC"
  ).all(parentId) as unknown as Kid[];
}
export function parentOwnsChild(parentId: string, childId: string): boolean {
  return kidsOf(parentId).some((k) => k.id === childId);
}

// ------------------------------------------------------------- 1 assistant
export function assistantEnabled(childId: string): boolean {
  const row = db().prepare("SELECT enabled FROM assistant_settings WHERE child_id = ?").get(childId) as { enabled: number } | undefined;
  return row ? row.enabled === 1 : true;
}
export function setAssistantEnabled(childId: string, enabled: boolean) {
  db().prepare(
    `INSERT INTO assistant_settings (child_id, enabled, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(child_id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at`
  ).run(childId, enabled ? 1 : 0, nowIso());
}
export function assistantLessons(childId: string) {
  const folders = visibleFolders(childId);
  return folders.filter((f) => f.kind === "unit" || f.kind === "subject")
    .map((f) => ({ id: f.id, name: f.name, kind: f.kind, subject_type: f.subject_type, parent_id: f.parent_id }));
}
function lessonContext(childId: string, folderId: string) {
  const folders = visibleFolders(childId);
  const folder = folders.find((f) => f.id === folderId);
  if (!folder) return null;
  const ids = descendantsOf(folderId, folders);
  const lines: string[] = [];
  // Stored lesson summary first (the child's own ملخص), then cards/questions/words.
  try {
    for (const r of db().prepare(
      `SELECT content_json FROM lesson_summaries WHERE folder_id IN (${placeholders(ids.length)}) LIMIT 3`
    ).all(...ids) as Array<{ content_json: string }>) {
      try {
        const c = JSON.parse(r.content_json) as Record<string, unknown>;
        const walk = (v: unknown) => {
          if (typeof v === "string" && v.trim().length > 8) lines.push(v.trim());
          else if (Array.isArray(v)) v.forEach(walk);
          else if (v && typeof v === "object") Object.values(v).forEach(walk);
        };
        walk(c);
      } catch { /* corrupt summary ignored */ }
    }
  } catch { /* table may not exist */ }
  for (const r of db().prepare(
    `SELECT front, back FROM study_cards WHERE folder_id IN (${placeholders(ids.length)}) LIMIT 25`
  ).all(...ids) as Array<{ front: string; back: string }>) lines.push(`${r.front}: ${r.back}`);
  const qs = db().prepare(
    `SELECT prompt, correct_answer, explanation_ar FROM questions WHERE folder_id IN (${placeholders(ids.length)}) LIMIT 25`
  ).all(...ids) as Array<{ prompt: string; correct_answer: string; explanation_ar: string }>;
  for (const q of qs) lines.push(`س: ${q.prompt} — ج: ${q.correct_answer}${q.explanation_ar ? ` (${q.explanation_ar})` : ""}`);
  for (const r of db().prepare(
    `SELECT word, meaning_ar, example_en FROM vocab_words WHERE folder_id IN (${placeholders(ids.length)}) LIMIT 25`
  ).all(...ids) as Array<{ word: string; meaning_ar: string; example_en: string }>)
    lines.push(`${r.word} = ${r.meaning_ar}${r.example_en ? ` — ${r.example_en}` : ""}`);
  return { folder, lines: lines.slice(0, 80), firstQuestion: qs[0] || null };
}

export interface AssistantDeps { generate?: (prompt: string) => Promise<string | null> }
async function defaultGenerate(prompt: string): Promise<string | null> {
  const { generateContentWithRetry, getConfiguredApiKeys, getExtractModel } = await import("./gemini");
  if (getConfiguredApiKeys().length === 0) return null;
  const { text } = await generateContentWithRetry(
    getExtractModel(), { contents: prompt, config: { temperature: 0.2, maxOutputTokens: 700 } }, 20000
  );
  return text ?? null;
}

export async function askAssistant(childId: string, folderId: string, question: string, deps: AssistantDeps = {}) {
  if (!assistantEnabled(childId)) return { ok: false as const, error: "مساعد رفيق مقفول من ولي الأمر", status: 403 };
  const safety = assistantSafetyCheck(question);
  if (!safety.ok) return { ok: true as const, answer: { steps: [safety.reply!], check: { question: "", answer: "", hint: "" }, source: "lesson" as const }, lessonName: "" };
  const ctx = lessonContext(childId, folderId);
  if (!ctx) return { ok: false as const, error: "الدرس مش موجود أو مش متاح ليك", status: 404 };
  if (!ctx.lines.length) {
    return { ok: true as const, lessonName: ctx.folder.name, answer: lessonFallbackAnswer({ lessonName: ctx.folder.name, lines: [], checkQuestion: "", checkAnswer: "" }) };
  }
  const child = getChildById(childId);
  let answer: AssistantAnswer | null = null;
  try {
    const raw = await (deps.generate ?? defaultGenerate)(buildAssistantPrompt({
      childName: child?.name || "بطل", grade: child?.grade_level || "",
      lessonName: ctx.folder.name, context: ctx.lines.join("\n"), question,
    }));
    answer = parseAssistantAnswer(raw);
  } catch { answer = null; }
  if (!answer) {
    // Relevant stored lines first (simple keyword overlap), still only lesson content.
    const words = new Set(question.split(/\s+/).filter((w) => w.length > 2));
    const ranked = [...ctx.lines].sort((a, b) =>
      [...words].filter((w) => b.includes(w)).length - [...words].filter((w) => a.includes(w)).length);
    answer = lessonFallbackAnswer({
      lessonName: ctx.folder.name, lines: ranked.slice(0, 4),
      checkQuestion: ctx.firstQuestion?.prompt || "", checkAnswer: ctx.firstQuestion?.correct_answer || "",
    });
  }
  db().prepare(
    "INSERT INTO assistant_log (child_id, folder_id, lesson_name, question, answer_json, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(childId, folderId, ctx.folder.name, question.slice(0, 500), JSON.stringify(answer), answer.source, nowIso());
  return { ok: true as const, answer, lessonName: ctx.folder.name };
}
export function assistantParentView(parentId: string) {
  return kidsOf(parentId).map((k) => ({
    child: k, enabled: assistantEnabled(k.id),
    log: db().prepare(
      "SELECT lesson_name, question, source, created_at FROM assistant_log WHERE child_id = ? ORDER BY id DESC LIMIT 10"
    ).all(k.id),
  }));
}

// ---------------------------------------------------------- 2 pronunciation
export function pronunciationDeck(childId: string) {
  const seen = new Set<string>(); const items: Array<{ word_id: string; word: string; meaning_ar: string; sentence: string; phonetic_ar: string }> = [];
  const push = (w: { id: string; word: string; meaning_ar: string; example_en?: string; phonetic_ar?: string }) => {
    if (seen.has(w.id) || !/^[A-Za-z][A-Za-z' -]*$/.test(w.word.trim())) return;
    seen.add(w.id);
    items.push({ word_id: w.id, word: w.word.trim(), meaning_ar: w.meaning_ar, sentence: (w.example_en || "").trim(), phonetic_ar: w.phonetic_ar || "" });
  };
  try {
    for (const r of db().prepare(
      `SELECT w.id, w.word, w.meaning_ar, w.example_en, w.phonetic_ar FROM words_of_day wod
       JOIN vocab_words w ON w.id = wod.word_id WHERE wod.child_id = ? AND wod.day = ? ORDER BY wod.position ASC`
    ).all(childId, dayKey()) as Array<{ id: string; word: string; meaning_ar: string; example_en: string; phonetic_ar: string }>) push(r);
  } catch { /* words_of_day may not exist */ }
  for (const w of getWeakWords(30, childId)) push(w);
  const stats = db().prepare(
    "SELECT COUNT(*) AS n, COALESCE(AVG(score),0) AS avg FROM pronunciation_attempts WHERE child_id = ? AND day = ?"
  ).get(childId, dayKey()) as { n: number; avg: number };
  return { items: items.slice(0, 15), todayAttempts: Number(stats.n), todayAvg: Math.round(Number(stats.avg)) };
}
export function recordPronunciation(childId: string, input: { wordId: string; target: string; heard: string }) {
  const target = String(input.target || "").slice(0, 200);
  const result = scorePronunciationText(target, String(input.heard || "").slice(0, 300));
  db().prepare(
    "INSERT INTO pronunciation_attempts (child_id, word_id, target, heard, score, day, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(childId, String(input.wordId || ""), target, result.heard, result.score, dayKey(), nowIso());
  if (input.wordId && result.score >= 60) {
    recordWordProgress(input.wordId, result.score >= 80, "pronunciation", childId);
    awardWordXp(childId, input.wordId, result.score >= 80, "pronunciation");
  }
  return result;
}

// ------------------------------------------------------------------ 3 math
export function solveMath(childId: string, problem: string) {
  const result = solveMathProblem(problem);
  db().prepare("INSERT INTO math_attempts (child_id, problem, kind, solved, day, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(childId, problem.slice(0, 300), result.supported ? result.kind : "", result.supported ? 1 : 0, dayKey(), nowIso());
  return result;
}
export function mathSolved(childId: string) {
  awardActivityXp(childId, "math-steps", 5, dayKey(), 25);
  return { ok: true };
}
/** Photo → extract the problem text only (never stored); parsing stays local/deterministic. */
export async function extractMathFromPhoto(imageBase64: string, mimeType: string) {
  const { generateContentWithRetry, getConfiguredApiKeys, getExtractModel } = await import("./gemini");
  if (getConfiguredApiKeys().length === 0) return { ok: false as const, error: "قراءة الصور غير متاحة حالياً — اكتب المسألة نصاً" };
  const { text } = await generateContentWithRetry(getExtractModel(), {
    contents: [{ role: "user", parts: [
      { text: "اقرأ المسألة الحسابية في الصورة وارجع نصها فقط كما هو (أرقام وعلامات)، من غير حل ومن غير أي كلام إضافي. لو مافيش مسألة حسابية ارجع: NONE" },
      { inlineData: { mimeType, data: imageBase64 } },
    ] }],
    config: { temperature: 0, maxOutputTokens: 120 },
  }, 20000);
  const problem = String(text || "").trim();
  if (!problem || problem === "NONE") return { ok: false as const, error: "مش شايف مسألة حسابية واضحة في الصورة" };
  return { ok: true as const, problem: problem.slice(0, 300) };
}

// ----------------------------------------------------------------- 4 store
export function storeState(childId: string) {
  const xpTotal = getGamificationSummary(childId).xpTotal;
  const spentRow = db().prepare("SELECT COALESCE(SUM(price),0) AS s FROM store_purchases WHERE child_id = ?").get(childId) as { s: number };
  const owned = new Set((db().prepare("SELECT item_id FROM store_purchases WHERE child_id = ?").all(childId) as Array<{ item_id: string }>).map((r) => r.item_id));
  const equipped: Record<string, string> = {};
  for (const r of db().prepare("SELECT slot, item_id FROM store_equipped WHERE child_id = ?").all(childId) as Array<{ slot: string; item_id: string }>)
    equipped[r.slot] = r.item_id;
  const { minted, balance } = coinBalance(xpTotal, Number(spentRow.s));
  return {
    xpTotal, minted, spent: Number(spentRow.s), balance, equipped,
    items: STORE_ITEMS.map((i) => ({ ...i, owned: owned.has(i.id), equipped: equipped[i.slot] === i.id })),
  };
}
export function buyStoreItem(childId: string, itemId: string) {
  const item = STORE_ITEMS.find((i) => i.id === itemId);
  if (!item) return { ok: false as const, error: "الحاجة دي مش في المتجر" };
  const state = storeState(childId);
  if (state.items.find((i) => i.id === itemId)?.owned) return { ok: false as const, error: "عندك دي أصلاً 🙂" };
  if (state.balance < item.price) return { ok: false as const, error: `محتاج ${item.price} عملة وعندك ${state.balance} — ذاكر واكسب XP أكتر` };
  db().prepare("INSERT INTO store_purchases (child_id, item_id, price, bought_at) VALUES (?, ?, ?, ?)")
    .run(childId, item.id, item.price, nowIso());
  equipStoreItem(childId, item.id);
  return { ok: true as const, state: storeState(childId) };
}
export function equipStoreItem(childId: string, itemId: string | null, slot?: string) {
  if (itemId === null) {
    if (slot) db().prepare("DELETE FROM store_equipped WHERE child_id = ? AND slot = ?").run(childId, slot);
    return { ok: true as const, state: storeState(childId) };
  }
  const item = STORE_ITEMS.find((i) => i.id === itemId);
  if (!item) return { ok: false as const, error: "مش موجود" };
  const owned = db().prepare("SELECT 1 AS x FROM store_purchases WHERE child_id = ? AND item_id = ?").get(childId, itemId);
  if (!owned) return { ok: false as const, error: "لازم تشتريها الأول" };
  db().prepare(
    `INSERT INTO store_equipped (child_id, slot, item_id) VALUES (?, ?, ?)
     ON CONFLICT(child_id, slot) DO UPDATE SET item_id = excluded.item_id`
  ).run(childId, item.slot, item.id);
  return { ok: true as const, state: storeState(childId) };
}
export function equippedLook(childId: string) {
  const state = storeState(childId);
  const look: Record<string, { id: string; emoji: string; color?: string; name: string }> = {};
  for (const [slot, id] of Object.entries(state.equipped)) {
    const item = STORE_ITEMS.find((i) => i.id === id);
    if (item) look[slot] = { id: item.id, emoji: item.emoji, color: item.color, name: item.name };
  }
  return look;
}

// ------------------------------------------------- activity (seasons/honor)
function activityBetween(childId: string, fromDay: string, toDay: string): SeasonStats & { days: Set<string> } {
  const fromIso = new Date(`${fromDay}T00:00:00+03:00`).toISOString();
  const toIso = new Date(`${toDay}T23:59:59+03:00`).toISOString();
  let answered = 0, correct = 0, sets = 0; const days = new Set<string>();
  const add = (iso: string, total: number, score: number) => {
    if (!iso || total <= 0) return;
    const day = dayKey(Date.parse(iso));
    if (day < fromDay || day > toDay) return;
    if (new Date(`${day}T12:00:00+03:00`).getUTCDay() === 5) return; // Friday rest
    answered += total; correct += Math.min(total, Math.max(0, score)); sets += 1; days.add(day);
  };
  for (const s of db().prepare(
    "SELECT score, total, created_at FROM practice_sessions WHERE child_id = ? AND total > 0 AND created_at >= ? AND created_at <= ?"
  ).all(childId, fromIso, toIso) as Array<{ score: number; total: number; created_at: string }>) add(s.created_at, s.total, s.score);
  try {
    for (const c of db().prepare(
      "SELECT score, total, completed_at FROM challenge_entries WHERE child_id = ? AND completed_at IS NOT NULL AND total > 0 AND completed_at >= ? AND completed_at <= ?"
    ).all(childId, fromIso, toIso) as Array<{ score: number; total: number; completed_at: string }>) add(c.completed_at, c.total, c.score);
  } catch { /* challenge tables may not exist */ }
  return { answered, correct, sets, activeDays: days.size, days };
}

// ---------------------------------------------------------------- 5 seasons
export function seasonForChild(childId: string, today = dayKey()) {
  const key = seasonKey(today);
  const from = `${key}-01`;
  const stats = activityBetween(childId, from, today);
  const goal = getDailyGoalConfig(childId).questionsGoal;
  const missions = seasonMissions(stats, goal);
  const allDone = missions.every((m) => m.done);
  if (allDone) {
    db().prepare(
      "INSERT OR IGNORE INTO child_rewards (child_id, kind, code, day, earned_at) VALUES (?, 'season', ?, '', ?)"
    ).run(childId, key, nowIso());
  }
  const badge = db().prepare(
    "SELECT earned_at FROM child_rewards WHERE child_id = ? AND kind = 'season' AND code = ?"
  ).get(childId, key) as { earned_at: string } | undefined;
  const child = getChildById(childId);
  const siblings = child ? kidsOf((db().prepare("SELECT parent_id FROM children WHERE id = ?").get(childId) as { parent_id: string }).parent_id) : [];
  const standings = siblings.map((k) => {
    const s = activityBetween(k.id, from, today);
    const g = getDailyGoalConfig(k.id).questionsGoal;
    return { child: k, points: seasonPoints(s, g), answered: s.answered, activeDays: s.activeDays, isMe: k.id === childId };
  }).sort((a, b) => b.points - a.points);
  return {
    seasonKey: key, isFriday: new Date(`${today}T12:00:00+03:00`).getUTCDay() === 5,
    stats: { answered: stats.answered, correct: stats.correct, activeDays: stats.activeDays, sets: stats.sets },
    missions, points: seasonPoints(stats, goal), badgeEarned: !!badge, standings,
  };
}

// --------------------------------------------------------------- 6 schedule
export function listSchedule(childId: string): ScheduleBlock[] {
  return db().prepare(
    "SELECT id, weekday, title, kind, start, end FROM child_schedule WHERE child_id = ? ORDER BY weekday, start"
  ).all(childId) as unknown as ScheduleBlock[];
}
export function addScheduleBlock(childId: string, block: Partial<ScheduleBlock>) {
  const err = validateScheduleBlock(block);
  if (err) return { ok: false as const, error: err };
  const id = uid();
  db().prepare("INSERT INTO child_schedule (id, child_id, weekday, title, kind, start, end, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, childId, block.weekday!, block.title!.trim().slice(0, 80),
      ["school", "tutor", "other"].includes(block.kind || "") ? block.kind! : "other",
      block.start!, block.end!, nowIso());
  return { ok: true as const, id };
}
export function updateScheduleBlock(childId: string, id: string, block: Partial<ScheduleBlock>) {
  const err = validateScheduleBlock(block);
  if (err) return { ok: false as const, error: err };
  // Scoped by child_id: a student can only ever edit their own schedule,
  // and a parent only their own children's (checked again at the API).
  const r = db().prepare(
    "UPDATE child_schedule SET weekday = ?, title = ?, kind = ?, start = ?, end = ? WHERE id = ? AND child_id = ?"
  ).run(block.weekday!, block.title!.trim().slice(0, 80),
    ["school", "tutor", "other"].includes(block.kind || "") ? block.kind! : "other",
    block.start!, block.end!, id, childId);
  if (!Number(r.changes)) return { ok: false as const, error: "الموعد مش موجود" };
  return { ok: true as const };
}
export function deleteScheduleBlock(childId: string, id: string) {
  db().prepare("DELETE FROM child_schedule WHERE id = ? AND child_id = ?").run(id, childId);
  return { ok: true as const };
}
export function todaySchedule(childId: string, today = dayKey()) {
  const weekday = new Date(`${today}T12:00:00+03:00`).getUTCDay();
  const blocks = listSchedule(childId);
  return {
    weekday, isFriday: weekday === 5,
    today: blocks.filter((b) => b.weekday === weekday),
    // No schedule at all yet: no suggestion until the student/parent adds one.
    windows: blocks.length ? studyWindows(blocks, weekday) : [],
    all: blocks,
  };
}

// ------------------------------------------------------------------- 7 push
export function pushPublicKey(): string { return getOrCreateVapidKeys().publicKey; }
export function savePushSubscription(input: { endpoint: string; p256dh: string; auth: string; parentId: string; childId: string; role: string }) {
  db().prepare(
    `INSERT INTO push_subscriptions (endpoint, parent_id, child_id, role, p256dh, auth, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET parent_id = excluded.parent_id, child_id = excluded.child_id,
       role = excluded.role, p256dh = excluded.p256dh, auth = excluded.auth`
  ).run(input.endpoint, input.parentId, input.childId, input.role, input.p256dh, input.auth, nowIso());
  return { ok: true as const };
}
export function deletePushSubscription(endpoint: string) {
  db().prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(endpoint);
  return { ok: true as const };
}
export function pushDeviceCount(parentId: string, childId: string): number {
  const row = db().prepare(
    "SELECT COUNT(*) AS n FROM push_subscriptions WHERE parent_id = ? OR child_id = ?"
  ).get(parentId, childId) as { n: number };
  return Number(row.n);
}
export async function sendPushToFamily(parentId: string, payload: { title: string; body: string; url: string }, role?: string) {
  const rows = (role
    ? db().prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE parent_id = ? AND role = ?").all(parentId, role)
    : db().prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE parent_id = ?").all(parentId)
  ) as Array<{ endpoint: string; p256dh: string; auth: string }>;
  let sent = 0, failed = 0;
  for (const row of rows) {
    try {
      const res = await sendWebPush(row, payload);
      if (res.ok) { sent++; db().prepare("UPDATE push_subscriptions SET last_sent_at = ? WHERE endpoint = ?").run(nowIso(), row.endpoint); }
      else { failed++; if (res.gone) deletePushSubscription(row.endpoint); }
    } catch { failed++; }
  }
  return { devices: rows.length, sent, failed };
}
/** Daily reminder payload per family; called by parent button or cron secret endpoint. */
export async function sendDailyReminders(parentId?: string) {
  const parents = parentId ? [{ id: parentId }] :
    db().prepare("SELECT DISTINCT parent_id AS id FROM push_subscriptions WHERE parent_id != ''").all() as Array<{ id: string }>;
  const today = dayKey();
  if (new Date(`${today}T12:00:00+03:00`).getUTCDay() === 5) return { skipped: "friday", families: 0, sent: 0 };
  let sent = 0;
  for (const p of parents) {
    const kids = kidsOf(p.id);
    const pending = kids.filter((k) => activityBetween(k.id, today, today).answered === 0);
    const body = pending.length
      ? `مراجعة النهارده جاهزة لـ ${pending.map((k) => k.name).join(" و")} 📚`
      : "برافو! مذاكرة النهارده خلصت 🎉";
    const res = await sendPushToFamily(p.id, { title: "رفيق المذاكرة", body, url: "/" });
    sent += res.sent;
  }
  return { skipped: null, families: parents.length, sent };
}

// ------------------------------------------------------------------- 8 duel
interface DuelQuestion { prompt: string; options: string[]; correct: string }
export function duelSubjects(childId: string) {
  const folders = visibleFolders(childId);
  return folders.filter((f) => f.kind === "subject").map((s) => {
    const ids = descendantsOf(s.id, folders);
    const row = db().prepare(
      `SELECT COUNT(*) AS n FROM questions WHERE folder_id IN (${placeholders(ids.length)}) AND question_type IN ('mcq','true_false')`
    ).get(...ids) as { n: number };
    return { id: s.id, name: s.name, questions: Number(row.n) };
  }).filter((s) => s.questions >= 5);
}
export function createDuel(childId: string, subjectId: string) {
  const folders = visibleFolders(childId);
  const subject = folders.find((f) => f.id === subjectId && f.kind === "subject");
  if (!subject) return { ok: false as const, error: "المادة مش متاحة" };
  const ids = descendantsOf(subjectId, folders);
  const rows = db().prepare(
    `SELECT prompt, options_json, correct_answer, question_type FROM questions
     WHERE folder_id IN (${placeholders(ids.length)}) AND question_type IN ('mcq','true_false')
     ORDER BY RANDOM() LIMIT 40`
  ).all(...ids) as Array<{ prompt: string; options_json: string; correct_answer: string; question_type: string }>;
  const questions: DuelQuestion[] = [];
  for (const r of rows) {
    let options: string[] = [];
    try { options = (JSON.parse(r.options_json || "[]") as unknown[]).map(String); } catch { options = []; }
    if (r.question_type === "true_false" && options.length < 2) options = ["صح", "غلط"];
    if (options.length >= 2 && options.includes(r.correct_answer)) questions.push({ prompt: r.prompt, options, correct: r.correct_answer });
    if (questions.length >= 10) break;
  }
  if (questions.length < 5) return { ok: false as const, error: "أسئلة المادة دي مش كفاية للتحدي (محتاج 5 على الأقل)" };
  const parentRow = db().prepare("SELECT parent_id FROM children WHERE id = ?").get(childId) as { parent_id: string };
  let code = duelCode();
  for (let i = 0; i < 5 && db().prepare("SELECT 1 AS x FROM duel_rooms WHERE code = ?").get(code); i++) code = duelCode();
  const id = uid();
  db().prepare(
    `INSERT INTO duel_rooms (id, code, parent_id, host_child_id, subject_name, questions_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, code, parentRow.parent_id, childId, subject.name, JSON.stringify(questions), nowIso());
  return { ok: true as const, room: duelState(childId, code) };
}
interface DuelRow {
  id: string; code: string; parent_id: string; host_child_id: string; guest_child_id: string | null;
  subject_name: string; questions_json: string; status: string;
  host_result_json: string | null; guest_result_json: string | null; created_at: string;
}
function duelRow(code: string): DuelRow | undefined {
  return db().prepare("SELECT * FROM duel_rooms WHERE code = ?").get(code.toUpperCase()) as DuelRow | undefined;
}
export function duelState(childId: string, code: string) {
  const row = duelRow(code);
  if (!row) return null;
  const parentRow = db().prepare("SELECT parent_id FROM children WHERE id = ?").get(childId) as { parent_id: string } | undefined;
  if (!parentRow || parentRow.parent_id !== row.parent_id) return null;
  const questions = JSON.parse(row.questions_json) as DuelQuestion[];
  const parse = (s: string | null) => (s ? JSON.parse(s) as { score: number; total: number; seconds: number } : null);
  const host = parse(row.host_result_json), guest = parse(row.guest_result_json);
  const winner = duelWinner(host, guest);
  const nameOf = (id: string | null) => (id ? getChildById(id)?.name || "" : "");
  return {
    code: row.code, subjectName: row.subject_name, status: row.status,
    host: { childId: row.host_child_id, name: nameOf(row.host_child_id), result: host },
    guest: row.guest_child_id ? { childId: row.guest_child_id, name: nameOf(row.guest_child_id), result: guest } : null,
    iAmHost: row.host_child_id === childId,
    iJoined: row.host_child_id === childId || row.guest_child_id === childId,
    myResult: row.host_child_id === childId ? host : row.guest_child_id === childId ? guest : null,
    // Correct answers are only revealed once both finished.
    questions: questions.map((q) => ({ prompt: q.prompt, options: q.options, ...(host && guest ? { correct: q.correct } : {}) })),
    winnerName: winner === "tie" ? "تعادل 🤝" : winner === "a" ? nameOf(row.host_child_id) : winner === "b" ? nameOf(row.guest_child_id) : null,
  };
}
export function joinDuel(childId: string, code: string) {
  const row = duelRow(code);
  if (!row) return { ok: false as const, error: "الكود مش صحيح" };
  const parentRow = db().prepare("SELECT parent_id FROM children WHERE id = ?").get(childId) as { parent_id: string } | undefined;
  if (!parentRow || parentRow.parent_id !== row.parent_id) return { ok: false as const, error: "التحدي ده لعيلة تانية" };
  if (row.host_child_id === childId) return { ok: true as const, room: duelState(childId, code) };
  if (row.guest_child_id && row.guest_child_id !== childId) return { ok: false as const, error: "الغرفة كملت خلاص" };
  db().prepare("UPDATE duel_rooms SET guest_child_id = ?, status = 'playing' WHERE id = ?").run(childId, row.id);
  return { ok: true as const, room: duelState(childId, code) };
}
export function submitDuel(childId: string, code: string, answers: string[], seconds: number) {
  const row = duelRow(code);
  if (!row) return { ok: false as const, error: "الكود مش صحيح" };
  const isHost = row.host_child_id === childId;
  if (!isHost && row.guest_child_id !== childId) return { ok: false as const, error: "إنت مش في التحدي ده" };
  const already = isHost ? row.host_result_json : row.guest_result_json;
  if (already) return { ok: true as const, room: duelState(childId, code) };
  const questions = JSON.parse(row.questions_json) as DuelQuestion[];
  const score = questions.reduce((s, q, i) => s + (String(answers[i] || "") === q.correct ? 1 : 0), 0);
  const result = { score, total: questions.length, seconds: Math.max(1, Math.min(3600, Math.round(seconds || 1))) };
  db().prepare(`UPDATE duel_rooms SET ${isHost ? "host_result_json" : "guest_result_json"} = ? WHERE id = ?`)
    .run(JSON.stringify(result), row.id);
  const fresh = duelRow(code)!;
  if (fresh.host_result_json && fresh.guest_result_json) {
    db().prepare("UPDATE duel_rooms SET status = 'done', finished_at = ? WHERE id = ?").run(nowIso(), row.id);
  }
  awardActivityXp(childId, "duel", 5 + score, row.id, 40);
  return { ok: true as const, room: duelState(childId, code) };
}

/** تقييم إجابة واحدة في تحدي الأخ المباشر دون كشف الإجابة الصحيحة. */
export function checkDuelAnswer(childId: string, code: string, index: number, answer: string) {
  const row = duelRow(String(code || ""));
  if (!row) return { ok: false as const, error: "الكود مش صحيح" };
  const isMember = row.host_child_id === childId || row.guest_child_id === childId;
  if (!isMember) return { ok: false as const, error: "إنت مش في التحدي ده" };
  const questions = JSON.parse(row.questions_json) as DuelQuestion[];
  const q = questions[Math.round(Number(index))];
  if (!q) return { ok: false as const, error: "السؤال مش موجود" };
  return {
    ok: true as const,
    correct: String(answer || "").trim() === String(q.correct || "").trim(),
  };
}

// ---------------------------------------------------------------- 9 journey
export function journeyMap(childId: string) {
  const folders = visibleFolders(childId);
  const subjects = folders.filter((f) => f.kind === "subject");
  return subjects.map((s) => {
    const units = folders.filter((f) => f.parent_id === s.id && f.kind === "unit");
    const unitStats = (units.length ? units : [s]).map((u) => {
      const ids = descendantsOf(u.id, folders);
      const totalRow = db().prepare(
        `SELECT (SELECT COUNT(*) FROM study_cards WHERE folder_id IN (${placeholders(ids.length)}))
              + (SELECT COUNT(*) FROM questions WHERE folder_id IN (${placeholders(ids.length)}))
              + (SELECT COUNT(*) FROM vocab_words WHERE folder_id IN (${placeholders(ids.length)})) AS n`
      ).get(...ids, ...ids, ...ids) as { n: number };
      let done = 0;
      try {
        const doneRow = db().prepare(
          `SELECT COUNT(*) AS n FROM item_reviews WHERE child_id = ? AND reps > 0 AND item_id IN (
             SELECT id FROM study_cards WHERE folder_id IN (${placeholders(ids.length)})
             UNION SELECT id FROM questions WHERE folder_id IN (${placeholders(ids.length)}))`
        ).get(childId, ...ids, ...ids) as { n: number };
        done = Number(doneRow.n);
        const wordRow = db().prepare(
          `SELECT COUNT(*) AS n FROM word_progress wp JOIN vocab_words w ON w.id = wp.word_id
           WHERE wp.child_id = ? AND wp.mastery_level >= 2 AND w.folder_id IN (${placeholders(ids.length)})`
        ).get(childId, ...ids) as { n: number };
        done += Number(wordRow.n);
      } catch { /* progress tables may not exist yet */ }
      return { id: u.id, name: u.name, total: Number(totalRow.n), done: Math.min(done, Number(totalRow.n)) };
    }).filter((u) => u.total > 0);
    const stations = journeyStations(unitStats);
    const total = stations.reduce((a, u) => a + u.total, 0);
    const done = stations.reduce((a, u) => a + u.done, 0);
    return {
      subject: { id: s.id, name: s.name, color: s.color, subject_type: s.subject_type },
      stations, pct: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  }).filter((j) => j.stations.length > 0);
}

// ----------------------------------------------------------------- 10 honor
export function honorBoard(parentId: string, today = dayKey()) {
  // Current Sat–Thu week (Friday rest): find Saturday of this week.
  const d = new Date(`${today}T12:00:00+03:00`);
  const back = (d.getUTCDay() + 1) % 7; // Sat=6 → 0
  const saturday = new Date(d.getTime() - back * 86400000).toISOString().slice(0, 10);
  const days = competitionDays(saturday);
  const elapsed = Math.max(1, days.filter((day) => day <= today).length);
  const kids = kidsOf(parentId);
  // Girl-character choice (رفيقة) marks feminine phrasing; name list is the fallback.
  const girlCharacter = new Set<string>();
  try {
    for (const r of db().prepare(
      "SELECT child_id FROM child_display_prefs WHERE character = 'girl'"
    ).all() as Array<{ child_id: string }>) girlCharacter.add(r.child_id);
  } catch { /* prefs table may not exist yet */ }
  // Same source + scoring as the family competition (sessions, challenges,
  // homework, Word Sprint, KG, 3D game, listening bonus): cards are ranked
  // by week result /100, champion first — never in family-list order.
  // One batched read for every child (competitionActivityForMany) instead
  // of a per-child competitionActivityFor loop.
  const activity = competitionActivityForMany(kids.map((k) => k.id), days[0], days[5]);
  const ranked = rankFamily(kids.map((k) => ({
    child: k,
    score: scoreChildWeek(
      k.id, k.grade_level, saturday,
      activity.get(k.id) ?? [],
      elapsed, k.daily_goal_questions, today
    ),
  })));
  return {
    weekFrom: saturday, weekTo: today,
    children: ranked.map(({ child: k, score, rank, isLeader }) => {
      const answered = Math.round(score.answered);
      const accuracy = score.answered > 0 ? Math.round((score.correct / score.answered) * 100) : 0;
      const badges = db().prepare(
        "SELECT COUNT(*) AS n FROM child_rewards WHERE child_id = ? AND earned_at >= ?"
      ).get(k.id, new Date(`${saturday}T00:00:00+03:00`).toISOString()) as { n: number };
      const gam = getGamificationSummary(k.id);
      const female = girlCharacter.has(k.id) || isFemaleHonorChild({ name: k.name });
      return {
        child: k, rank, isLeader, weekScore: score.score, female,
        answered, accuracy, activeDays: score.active_days,
        badges: Number(badges.n), streak: gam.streak, level: gam.level,
        highlights: honorHighlights({ answered, accuracy, activeDays: score.active_days, badges: Number(badges.n), streak: gam.streak, female }),
      };
    }),
  };
}
