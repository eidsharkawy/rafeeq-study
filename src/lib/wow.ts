import crypto from "node:crypto";
import { dayKey } from "./dates";
import { getChildById, getChildOwnerParentId, getDb, getWeakWords } from "./db";
import { ensureEightIdeasSchema, getMistakeNotebook } from "./eight-ideas";
import { awardActivityXp } from "./gamification";
import { isRightAnswer } from "./learn-shared";
import {
  descendantsOf, ensureLearningSchema, getDailyReviewSummary, parseOptions,
  placeholders, recordItemReview, shuffle, visibleFolders, type FolderRow,
} from "./learning";
import { assistantEnabled, ensureNextTenSchema, honorBoard, setAssistantEnabled } from "./next-ten";
import { CHOICE_ONLY_SQL, isChoiceQuestionRow, isCorruptChoiceQuestion } from "./quiz-choice-helper";
import { subjectMasteryMap } from "./ten-more";
import {
  ADVENTURE_CHAPTERS, arithmeticVariant, bankMastered, buildBedtimeStory,
  buildTutorPlan, familyRoomCode, familyStandings, familyWinner,
  honorAnnouncerScript, labExperiment, LAB_EXPERIMENTS, shuffleSeeded,
  treasureProgress, type BankVariant, type TreasureIsland, type WowQuestion,
} from "./wow-core";

/**
 * Ten «wow» features — server side. Additive lazy tables only; existing data,
 * XP and progress are never rewritten. Questions always come from the child's
 * own visible subjects; nothing is invented (arithmetic variants are
 * recomputed, everything else is a real stored question).
 */

export const WOW_DDL = `
  CREATE TABLE IF NOT EXISTS wow_sessions (
    id TEXT PRIMARY KEY, child_id TEXT NOT NULL, kind TEXT NOT NULL,
    state_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_wow_sessions_child ON wow_sessions(child_id, kind, created_at DESC);
  CREATE TABLE IF NOT EXISTS wow_bank_progress (
    child_id TEXT NOT NULL, question_id TEXT NOT NULL,
    streak INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
    mastered_at TEXT, updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, question_id)
  );
  CREATE TABLE IF NOT EXISTS wow_family_rooms (
    code TEXT PRIMARY KEY, parent_id TEXT NOT NULL, host_child_id TEXT NOT NULL,
    subject_name TEXT NOT NULL DEFAULT '', questions_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'waiting', created_at TEXT NOT NULL, finished_at TEXT
  );
  CREATE TABLE IF NOT EXISTS wow_family_players (
    code TEXT NOT NULL, player_key TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL DEFAULT '',
    answers_json TEXT NOT NULL DEFAULT '[]', score INTEGER, seconds INTEGER,
    joined_at TEXT NOT NULL, finished_at TEXT,
    PRIMARY KEY (code, player_key)
  );
  CREATE TABLE IF NOT EXISTS wow_voice_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, child_id TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'voice', lesson_name TEXT NOT NULL DEFAULT '',
    question TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS wow_tutor_overrides (
    child_id TEXT PRIMARY KEY, minutes INTEGER NOT NULL DEFAULT 30,
    focus_subject_id TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS wow_lab_log (
    child_id TEXT NOT NULL, experiment_id TEXT NOT NULL,
    pre_correct INTEGER, post_correct INTEGER, completed_at TEXT,
    updated_at TEXT NOT NULL, PRIMARY KEY (child_id, experiment_id)
  );
  CREATE TABLE IF NOT EXISTS wow_bedtime_log (
    child_id TEXT NOT NULL, day TEXT NOT NULL, words INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (child_id, day)
  );
`;

let schemaReady = false;
export function ensureWowSchema() {
  if (schemaReady) return;
  ensureLearningSchema();
  ensureEightIdeasSchema();
  ensureNextTenSchema();
  getDb().exec(WOW_DDL);
  schemaReady = true;
}
function db() { ensureWowSchema(); return getDb(); }
const nowIso = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

interface Kid { id: string; name: string; avatar: string; color: string; grade_level: string }
function kidsOf(parentId: string): Kid[] {
  return db().prepare(
    "SELECT id, name, avatar, color, grade_level FROM children WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC"
  ).all(parentId) as unknown as Kid[];
}

// ------------------------------------------------------------ question pool
interface PoolQuestion extends WowQuestion { correct_answer: string; explanation_ar: string; folder_id: string }

function ancestorOf(folderId: string, kind: string, byId: Map<string, FolderRow>): FolderRow | null {
  let cur = byId.get(folderId);
  let guard = 0;
  while (cur && guard++ < 20) {
    if (cur.kind === kind) return cur;
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  return null;
}

/** Valid choice questions from the child's own visible folders only. */
function questionPool(childId: string, folderIds?: string[]): PoolQuestion[] {
  const folders = visibleFolders(childId);
  const byId = new Map(folders.map((f) => [f.id, f]));
  const ids = folderIds?.length ? folderIds.filter((id) => byId.has(id)) : folders.map((f) => f.id);
  if (!ids.length) return [];
  const rows = db().prepare(
    `SELECT id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar
     FROM questions WHERE folder_id IN (${placeholders(ids.length)}) AND ${CHOICE_ONLY_SQL} LIMIT 600`
  ).all(...ids) as Array<{
    id: string; folder_id: string; question_type: string; prompt: string;
    options_json: string; correct_answer: string; explanation_ar: string;
  }>;
  const out: PoolQuestion[] = [];
  for (const r of rows) {
    const options = parseOptions(r.options_json);
    if (!isChoiceQuestionRow(r.question_type, options)) continue;
    if (isCorruptChoiceQuestion({ question_type: r.question_type, options, correct_answer: r.correct_answer })) continue;
    const subject = ancestorOf(r.folder_id, "subject", byId);
    const unit = ancestorOf(r.folder_id, "unit", byId);
    out.push({
      id: r.id, prompt: r.prompt, options, correct_answer: r.correct_answer,
      explanation_ar: r.explanation_ar || "", folder_id: r.folder_id,
      subject_name: subject?.name || byId.get(r.folder_id)?.name || "",
      lesson_name: byId.get(r.folder_id)?.name || "",
      unit_id: unit?.id || subject?.id || r.folder_id,
      unit_name: unit?.name || subject?.name || byId.get(r.folder_id)?.name || "",
    });
  }
  return out;
}
const publicQ = (q: PoolQuestion): WowQuestion => ({
  id: q.id, prompt: q.prompt, options: q.options,
  subject_name: q.subject_name, lesson_name: q.lesson_name,
  unit_id: q.unit_id, unit_name: q.unit_name,
});

// --------------------------------------------------------------- sessions
function saveSession(childId: string, kind: string, state: unknown, id: string = uid()): string {
  db().prepare(
    `INSERT INTO wow_sessions (id, child_id, kind, state_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`
  ).run(id, childId, kind, JSON.stringify(state), nowIso(), nowIso());
  return id;
}
function loadSession<T>(childId: string, id: string, kind: string): T | null {
  const row = db().prepare(
    "SELECT state_json FROM wow_sessions WHERE id = ? AND child_id = ? AND kind = ?"
  ).get(id, childId, kind) as { state_json: string } | undefined;
  if (!row) return null;
  try { return JSON.parse(row.state_json) as T; } catch { return null; }
}

// ---------------------------------------------------------- 1 voice buddy
export function voiceBuddyState(childId: string) {
  return { enabled: assistantEnabled(childId) };
}
export function logVoiceQuestion(childId: string, mode: string, lessonName: string, question: string) {
  db().prepare(
    "INSERT INTO wow_voice_log (child_id, mode, lesson_name, question, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run(childId, mode === "text" ? "text" : "voice", String(lessonName || "").slice(0, 160),
    String(question || "").slice(0, 500), nowIso());
  return { ok: true };
}
export function voiceParentView(parentId: string) {
  return kidsOf(parentId).map((k) => ({
    child: k, enabled: assistantEnabled(k.id),
    log: db().prepare(
      "SELECT mode, lesson_name, question, created_at FROM wow_voice_log WHERE child_id = ? ORDER BY id DESC LIMIT 10"
    ).all(k.id),
  }));
}
export function setVoiceEnabled(parentId: string, childId: string, enabled: boolean) {
  if (!kidsOf(parentId).some((k) => k.id === childId)) return { ok: false as const, error: "الطفل مش في عيلتك" };
  setAssistantEnabled(childId, enabled);
  return { ok: true as const, enabled };
}

// ------------------------------------------------------------- 3 adventure
interface AdventureState {
  questions: PoolQuestion[]; idx: number; correct: number;
  choices: number[]; awaitingChoice: boolean; done: boolean; lastCorrect: boolean | null;
}
export function startAdventure(childId: string) {
  const pool = shuffle(questionPool(childId));
  if (pool.length < 3) return { ok: false as const, error: "لسه مفيش أسئلة كفاية في موادك للمغامرة — اطلب من ولي الأمر يضيف دروس" };
  const questions = pool.slice(0, ADVENTURE_CHAPTERS.length);
  const state: AdventureState = { questions, idx: 0, correct: 0, choices: [], awaitingChoice: false, done: false, lastCorrect: null };
  const id = saveSession(childId, "adventure", state);
  return { ok: true as const, ...adventureView(id, state) };
}
function adventureView(id: string, s: AdventureState) {
  return {
    sessionId: id, idx: s.idx, total: s.questions.length, doors: s.correct,
    done: s.done, awaitingChoice: s.awaitingChoice, lastCorrect: s.lastCorrect,
    choices: s.choices,
    question: !s.done && !s.awaitingChoice ? publicQ(s.questions[s.idx]) : null,
  };
}
export function answerAdventure(childId: string, sessionId: string, answer: string) {
  const s = loadSession<AdventureState>(childId, sessionId, "adventure");
  if (!s || s.done || s.awaitingChoice) return { ok: false as const, error: "المغامرة دي خلصت أو مش موجودة" };
  const q = s.questions[s.idx];
  const correct = isRightAnswer(String(answer || ""), q.correct_answer);
  s.lastCorrect = correct;
  recordItemReview(childId, "question", q.id, correct, "adventure");
  if (correct) {
    s.correct++;
    s.awaitingChoice = true; // correct answer opens the story door → choice
  }
  saveSession(childId, "adventure", s, sessionId);
  return {
    ok: true as const, correct,
    correct_answer: correct ? null : q.correct_answer,
    explanation_ar: q.explanation_ar,
    ...adventureView(sessionId, s),
  };
}
export function chooseAdventure(childId: string, sessionId: string, choiceIdx: number) {
  const s = loadSession<AdventureState>(childId, sessionId, "adventure");
  if (!s || s.done || !s.awaitingChoice) return { ok: false as const, error: "مفيش اختيار مستني دلوقتي" };
  s.choices[s.idx] = choiceIdx === 1 ? 1 : 0;
  s.awaitingChoice = false;
  s.idx++;
  if (s.idx >= s.questions.length) {
    s.done = true;
    awardActivityXp(childId, "adventure", 10 + s.correct * 2, sessionId, 40);
  }
  saveSession(childId, "adventure", s, sessionId);
  return { ok: true as const, ...adventureView(sessionId, s) };
}

// ------------------------------------------------------ 4 live family room
interface FamilyState {
  code: string; subjectName: string; status: string;
  questions: Array<{ prompt: string; options: string[] }>;
  players: Array<{ key: string; name: string; role: string; score: number | null; seconds: number | null; finished: boolean }>;
  winnerName: string | null; referee: string;
}
function familyRow(code: string) {
  return db().prepare("SELECT * FROM wow_family_rooms WHERE code = ?").get(code.toUpperCase()) as
    { code: string; parent_id: string; host_child_id: string; subject_name: string; questions_json: string; status: string } | undefined;
}
function familyView(code: string): FamilyState | null {
  const row = familyRow(code);
  if (!row) return null;
  const questions = JSON.parse(row.questions_json) as PoolQuestion[];
  const players = (db().prepare(
    "SELECT player_key, name, role, score, seconds, finished_at FROM wow_family_players WHERE code = ? ORDER BY joined_at ASC"
  ).all(row.code) as Array<{ player_key: string; name: string; role: string; score: number | null; seconds: number | null; finished_at: string | null }>)
    .map((p) => ({ key: p.player_key, name: p.name, role: p.role, score: p.score, seconds: p.seconds, finished: Boolean(p.finished_at) }));
  const results = players.map((p) => ({
    name: p.name, role: p.role, score: p.score ?? 0, total: questions.length,
    seconds: p.seconds ?? 0, finished: p.finished,
  }));
  const winnerName = familyWinner(results);
  const standings = familyStandings(results);
  const referee = winnerName
    ? `رفيق الحكم بيعلن: الفائز هو ${winnerName}! 🎉`
    : players.length < 2
      ? "رفيق الحكم مستني باقي العيلة تدخل بالكود…"
      : standings.some((p) => p.finished)
        ? `رفيق الحكم: ${standings[0].name} متقدم دلوقتي بـ ${standings[0].score}/${questions.length}، ولسه الباقي بيلعب!`
        : "رفيق الحكم: الكل جاهز؟ الأسئلة واحدة للكل، والأسرع والأصح يكسب!";
  return {
    code: row.code, subjectName: row.subject_name, status: row.status,
    questions: questions.map((q) => ({ prompt: q.prompt, options: q.options })),
    players, winnerName, referee,
  };
}
export function familySubjects(childId: string) {
  const bySubject = new Map<string, number>();
  for (const q of questionPool(childId)) bySubject.set(q.subject_name || "عام", (bySubject.get(q.subject_name || "عام") || 0) + 1);
  return [...bySubject.entries()].filter(([, n]) => n >= 5).map(([name, questions]) => ({ name, questions }));
}
export function createFamilyRoom(childId: string, subjectName: string, playerName: string, role: string) {
  const parentId = getChildOwnerParentId(childId) || "";
  const pool = shuffle(questionPool(childId).filter((q) => !subjectName || q.subject_name === subjectName));
  if (pool.length < 5) return { ok: false as const, error: "المادة دي مفيهاش 5 أسئلة اختيار من متعدد لسه" };
  let code = familyRoomCode();
  for (let i = 0; i < 8 && familyRow(code); i++) code = familyRoomCode();
  db().prepare(
    "INSERT INTO wow_family_rooms (code, parent_id, host_child_id, subject_name, questions_json, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(code, parentId, childId, subjectName || pool[0].subject_name || "", JSON.stringify(pool.slice(0, 8)), nowIso());
  return joinFamilyRoom(childId, code, playerName, role);
}
/**
 * Join is family-only: the joining device must be signed in as a child of the
 * SAME parent who owns the room (parents play from a child's signed-in device
 * or the parent session via the parent API). The code alone never lets a
 * stranger in.
 */
export function joinFamilyRoom(childId: string, code: string, playerName: string, role: string) {
  const row = familyRow(String(code || ""));
  if (!row) return { ok: false as const, error: "الكود مش موجود — اتأكد منه وجرّب تاني" };
  const parentId = getChildOwnerParentId(childId) || "";
  if (!parentId || parentId !== row.parent_id) return { ok: false as const, error: "الغرفة دي لعيلة تانية — تحدي العيلة للعيلة الواحدة بس" };
  const name = String(playerName || "").trim().slice(0, 40) || getChildById(childId)?.name || "بطل";
  const key = `${childId}:${name.toLowerCase()}`;
  db().prepare(
    `INSERT OR IGNORE INTO wow_family_players (code, player_key, name, role, joined_at) VALUES (?, ?, ?, ?, ?)`
  ).run(row.code, key, name, String(role || "").slice(0, 20), nowIso());
  db().prepare("UPDATE wow_family_rooms SET status = 'playing' WHERE code = ? AND status = 'waiting'").run(row.code);
  return { ok: true as const, playerKey: key, room: familyView(row.code)! };
}
export function familyRoomState(childId: string, code: string) {
  const row = familyRow(String(code || ""));
  if (!row) return { ok: false as const, error: "الكود مش موجود" };
  const parentId = getChildOwnerParentId(childId) || "";
  if (!parentId || parentId !== row.parent_id) return { ok: false as const, error: "الغرفة دي لعيلة تانية" };
  return { ok: true as const, room: familyView(row.code)! };
}
export function submitFamilyRoom(childId: string, code: string, playerKey: string, answers: string[], seconds: number) {
  const row = familyRow(String(code || ""));
  if (!row) return { ok: false as const, error: "الكود مش موجود" };
  const parentId = getChildOwnerParentId(childId) || "";
  if (!parentId || parentId !== row.parent_id) return { ok: false as const, error: "الغرفة دي لعيلة تانية" };
  const player = db().prepare(
    "SELECT finished_at FROM wow_family_players WHERE code = ? AND player_key = ?"
  ).get(row.code, playerKey) as { finished_at: string | null } | undefined;
  if (!player) return { ok: false as const, error: "ادخل الغرفة الأول باسمك" };
  if (player.finished_at) return { ok: true as const, room: familyView(row.code)! };
  const questions = JSON.parse(row.questions_json) as PoolQuestion[];
  const score = questions.reduce((s, q, i) => s + (isRightAnswer(String(answers[i] || ""), q.correct_answer) ? 1 : 0), 0);
  db().prepare(
    "UPDATE wow_family_players SET answers_json = ?, score = ?, seconds = ?, finished_at = ? WHERE code = ? AND player_key = ?"
  ).run(JSON.stringify(answers.slice(0, questions.length)), score,
    Math.max(1, Math.min(3600, Math.round(seconds) || 1)), nowIso(), row.code, playerKey);
  const view = familyView(row.code)!;
  if (view.players.length >= 2 && view.players.every((p) => p.finished)) {
    db().prepare("UPDATE wow_family_rooms SET status = 'done', finished_at = ? WHERE code = ?").run(nowIso(), row.code);
    awardActivityXp(childId, "family-live", 5 + score, row.code, 40);
    return { ok: true as const, room: familyView(row.code)! };
  }
  return { ok: true as const, room: view };
}

/** تقييم إجابة واحدة في تحدي العيلة دون كشف الإجابة الصحيحة. */
export function checkFamilyAnswer(childId: string, code: string, index: number, answer: string) {
  const row = familyRow(String(code || ""));
  if (!row) return { ok: false as const, error: "الكود مش موجود" };
  const parentId = getChildOwnerParentId(childId) || "";
  if (!parentId || parentId !== row.parent_id) {
    return { ok: false as const, error: "الغرفة دي لعيلة تانية" };
  }
  const questions = JSON.parse(row.questions_json) as PoolQuestion[];
  const q = questions[Math.round(Number(index))];
  if (!q) return { ok: false as const, error: "السؤال مش موجود" };
  return {
    ok: true as const,
    correct: isRightAnswer(String(answer || ""), q.correct_answer),
  };
}

// ----------------------------------------------------------- 5 virtual lab
export function virtualLabState(childId: string) {
  const rows = db().prepare(
    "SELECT experiment_id, pre_correct, post_correct, completed_at FROM wow_lab_log WHERE child_id = ?"
  ).all(childId) as Array<{ experiment_id: string; pre_correct: number | null; post_correct: number | null; completed_at: string | null }>;
  const byId = new Map(rows.map((r) => [r.experiment_id, r]));
  return {
    experiments: LAB_EXPERIMENTS.map((e) => ({
      id: e.id, title: e.title, goal: e.goal, steps: e.steps, observe: e.observe, safety: e.safety,
      pre: { prompt: e.pre.prompt, options: shuffleSeeded(e.pre.options, e.id + childId) },
      post: { prompt: e.post.prompt, options: shuffleSeeded(e.post.options, e.id + ":post" + childId) },
      preCorrect: byId.get(e.id)?.pre_correct === null || byId.get(e.id)?.pre_correct === undefined ? null : byId.get(e.id)!.pre_correct === 1,
      postCorrect: byId.get(e.id)?.post_correct === null || byId.get(e.id)?.post_correct === undefined ? null : byId.get(e.id)!.post_correct === 1,
      completed: Boolean(byId.get(e.id)?.completed_at),
    })),
  };
}
export function answerVirtualLab(childId: string, experimentId: string, phase: string, answer: string) {
  const exp = labExperiment(experimentId);
  if (!exp || (phase !== "pre" && phase !== "post")) return { ok: false as const, error: "تجربة غير معروفة" };
  const q = phase === "pre" ? exp.pre : exp.post;
  const correct = isRightAnswer(String(answer || ""), q.correct);
  const col = phase === "pre" ? "pre_correct" : "post_correct";
  db().prepare(
    `INSERT INTO wow_lab_log (child_id, experiment_id, ${col}, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(child_id, experiment_id) DO UPDATE SET ${col} = excluded.${col}, updated_at = excluded.updated_at`
  ).run(childId, exp.id, correct ? 1 : 0, nowIso());
  if (phase === "post") {
    db().prepare("UPDATE wow_lab_log SET completed_at = COALESCE(completed_at, ?) WHERE child_id = ? AND experiment_id = ?")
      .run(nowIso(), childId, exp.id);
    awardActivityXp(childId, "virtual-lab", correct ? 10 : 5, exp.id, 30);
  }
  return { ok: true as const, correct, correct_answer: q.correct, observe: exp.observe, ...virtualLabState(childId) };
}

// ------------------------------------------------------ 6 smart mistake bank
interface BankItem {
  source_question_id: string; subject_name: string; lesson_name: string;
  variant: BankVariant; streak: number; mastered: boolean;
}
function bankItems(childId: string): BankItem[] {
  const notebook = getMistakeNotebook(childId);
  const progress = new Map(
    (db().prepare("SELECT question_id, streak, mastered_at FROM wow_bank_progress WHERE child_id = ?").all(childId) as
      Array<{ question_id: string; streak: number; mastered_at: string | null }>)
      .map((r) => [r.question_id, r])
  );
  const pool = questionPool(childId);
  const byFolder = new Map<string, PoolQuestion[]>();
  for (const q of pool) {
    const list = byFolder.get(q.folder_id) || [];
    list.push(q); byFolder.set(q.folder_id, list);
  }
  const items: BankItem[] = [];
  for (const m of notebook.open.slice(0, 12)) {
    const streak = progress.get(m.question_id)?.streak || 0;
    const seed = `${childId}:${m.question_id}:${streak}:${dayKey()}`;
    let variant = arithmeticVariant(m.question.prompt, m.question.options, m.correct_answer, seed);
    if (!variant) {
      const siblings = (byFolder.get(m.folder_id) || []).filter((q) => q.id !== m.question_id);
      if (siblings.length) {
        const sib = siblings[Math.floor(Math.abs([...seed].reduce((a, c) => a + c.charCodeAt(0), 0)) % siblings.length)];
        variant = {
          prompt: sib.prompt, options: shuffleSeeded(sib.options, seed), correct_answer: sib.correct_answer,
          kind: "sibling", note: `سؤال تاني من نفس درس «${m.lesson_name}» عشان تثبت الفكرة`,
        };
      } else {
        variant = {
          prompt: m.question.prompt, options: shuffleSeeded(m.question.options, seed),
          correct_answer: m.correct_answer, kind: "retry",
          note: "نفس السؤال تاني بترتيب اختيارات مختلف لحد ما تتقنه",
        };
      }
    }
    items.push({
      source_question_id: m.question_id, subject_name: m.subject_name,
      lesson_name: m.lesson_name, variant, streak, mastered: bankMastered(streak),
    });
  }
  return items;
}
export function smartBankState(childId: string) {
  const items = bankItems(childId);
  const masteredCount = (db().prepare(
    "SELECT COUNT(*) AS n FROM wow_bank_progress WHERE child_id = ? AND mastered_at IS NOT NULL"
  ).get(childId) as { n: number }).n;
  return {
    openMistakes: getMistakeNotebook(childId).openCount,
    masteredCount: Number(masteredCount),
    items: items.map((i) => ({
      source_question_id: i.source_question_id, subject_name: i.subject_name,
      lesson_name: i.lesson_name, prompt: i.variant.prompt, options: i.variant.options,
      kind: i.variant.kind, note: i.variant.note, streak: i.streak, mastered: i.mastered,
    })),
  };
}
export function answerSmartBank(childId: string, sourceQuestionId: string, answer: string) {
  const item = bankItems(childId).find((i) => i.source_question_id === sourceQuestionId);
  if (!item) return { ok: false as const, error: "السؤال ده مش في بنك أخطائك دلوقتي" };
  const correct = isRightAnswer(String(answer || ""), item.variant.correct_answer);
  const streak = correct ? item.streak + 1 : 0;
  const mastered = bankMastered(streak);
  db().prepare(
    `INSERT INTO wow_bank_progress (child_id, question_id, streak, attempts, mastered_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?)
     ON CONFLICT(child_id, question_id) DO UPDATE SET streak = excluded.streak,
       attempts = attempts + 1,
       mastered_at = COALESCE(mastered_at, excluded.mastered_at),
       updated_at = excluded.updated_at`
  ).run(childId, sourceQuestionId, streak, mastered ? nowIso() : null, nowIso());
  // Feed the notebook too: mastering here closes the original mistake.
  recordItemReview(childId, "question", sourceQuestionId, correct, "smart-bank");
  if (correct) awardActivityXp(childId, "smart-bank", mastered ? 10 : 3, `${sourceQuestionId}:${streak}`, 40);
  return {
    ok: true as const, correct, correct_answer: item.variant.correct_answer,
    streak, mastered, ...smartBankState(childId),
  };
}

// --------------------------------------------------------- 7 treasure map
interface TreasureState { questions: PoolQuestion[]; answers: Record<string, boolean> }
function treasureIslands(childId: string, s: TreasureState | null): TreasureIsland[] {
  const folders = visibleFolders(childId);
  const units = folders.filter((f) => f.kind === "unit");
  const pool = questionPool(childId);
  const byUnit = new Map<string, PoolQuestion[]>();
  for (const q of pool) {
    const list = byUnit.get(q.unit_id!) || [];
    list.push(q); byUnit.set(q.unit_id!, list);
  }
  const subjectOf = (unit: FolderRow) => folders.find((f) => f.id === unit.parent_id)?.name || "";
  const islands: TreasureIsland[] = [];
  const seen = new Set<string>();
  for (const u of units) {
    const qs = byUnit.get(u.id) || [];
    if (!qs.length) continue;
    seen.add(u.id);
    const total = Math.min(3, qs.length);
    const keys = s ? s.questions.filter((q) => q.unit_id === u.id && s.answers[q.id]).length : 0;
    islands.push({
      unit_id: u.id, unit_name: u.name, subject_name: subjectOf(u),
      total, keys: Math.min(keys, total), done: keys >= total,
    });
  }
  // Subjects without units still get an island.
  for (const [unitId, qs] of byUnit) {
    if (seen.has(unitId) || !qs.length) continue;
    const total = Math.min(3, qs.length);
    const keys = s ? s.questions.filter((q) => q.unit_id === unitId && s.answers[q.id]).length : 0;
    islands.push({
      unit_id: unitId, unit_name: qs[0].unit_name || qs[0].subject_name || "جزيرة",
      subject_name: qs[0].subject_name || "", total, keys: Math.min(keys, total), done: keys >= total,
    });
  }
  return islands.slice(0, 12);
}
export function treasureMapState(childId: string, sessionId?: string) {
  const s = sessionId ? loadSession<TreasureState>(childId, sessionId, "treasure") : null;
  const islands = treasureIslands(childId, s);
  const next = s ? s.questions.find((q) => s.answers[q.id] === undefined) : undefined;
  return {
    sessionId: sessionId || null, islands,
    progress: treasureProgress(islands),
    question: next ? publicQ(next) : null,
    answered: s ? Object.keys(s.answers).length : 0,
  };
}
export function startTreasureMap(childId: string) {
  const pool = questionPool(childId);
  if (pool.length < 3) return { ok: false as const, error: "لسه مفيش أسئلة كفاية في موادك لخريطة الكنز" };
  const islands = treasureIslands(childId, null);
  const questions: PoolQuestion[] = [];
  for (const island of islands) {
    questions.push(...shuffle(pool.filter((q) => q.unit_id === island.unit_id)).slice(0, island.total));
  }
  const state: TreasureState = { questions, answers: {} };
  const id = saveSession(childId, "treasure", state);
  return { ok: true as const, ...treasureMapState(childId, id) };
}
export function answerTreasureMap(childId: string, sessionId: string, questionId: string, answer: string) {
  const s = loadSession<TreasureState>(childId, sessionId, "treasure");
  if (!s) return { ok: false as const, error: "خريطة الكنز دي مش موجودة — ابدأ واحدة جديدة" };
  const q = s.questions.find((x) => x.id === questionId);
  if (!q || s.answers[questionId] !== undefined) return { ok: false as const, error: "السؤال ده اتجاوب خلاص" };
  const correct = isRightAnswer(String(answer || ""), q.correct_answer);
  s.answers[questionId] = correct;
  recordItemReview(childId, "question", q.id, correct, "treasure-map");
  if (correct) awardActivityXp(childId, "treasure-map", 3, `${sessionId}:${questionId}`, 40);
  saveSession(childId, "treasure", s, sessionId);
  const view = treasureMapState(childId, sessionId);
  if (view.progress.treasureReached) awardActivityXp(childId, "treasure-map", 15, sessionId, 60);
  return { ok: true as const, correct, correct_answer: correct ? null : q.correct_answer, explanation_ar: q.explanation_ar, ...view };
}

// ------------------------------------------------------------- 8 mini tutor
function tutorOverride(childId: string) {
  const row = db().prepare(
    "SELECT minutes, focus_subject_id, note FROM wow_tutor_overrides WHERE child_id = ?"
  ).get(childId) as { minutes: number; focus_subject_id: string; note: string } | undefined;
  return row || { minutes: 30, focus_subject_id: "", note: "" };
}
function yesterdayAccuracy(childId: string): number | null {
  const today = dayKey();
  const y = new Date(`${today}T12:00:00+03:00`);
  y.setUTCDate(y.getUTCDate() - 1);
  if (y.getUTCDay() === 5) y.setUTCDate(y.getUTCDate() - 1); // skip Friday rest
  const day = y.toISOString().slice(0, 10);
  const from = new Date(`${day}T00:00:00+03:00`).toISOString();
  const to = new Date(`${day}T23:59:59+03:00`).toISOString();
  let answered = 0, correct = 0;
  for (const s of db().prepare(
    "SELECT score, total FROM practice_sessions WHERE child_id = ? AND total > 0 AND created_at >= ? AND created_at <= ?"
  ).all(childId, from, to) as Array<{ score: number; total: number }>) {
    answered += s.total; correct += Math.min(s.total, Math.max(0, s.score));
  }
  return answered >= 5 ? Math.round((correct / answered) * 100) : null;
}
export function miniTutorPlan(childId: string) {
  const override = tutorOverride(childId);
  const mastery = subjectMasteryMap(childId);
  const today = dayKey();
  const isFriday = new Date(`${today}T12:00:00+03:00`).getUTCDay() === 5;
  const plan = buildTutorPlan({
    isFriday,
    yesterdayAccuracy: yesterdayAccuracy(childId),
    subjects: mastery.subjects.map((s) => ({
      subject_id: s.subject_id, subject_name: s.subject_name, accuracy: s.pct, attempted: s.attempted,
    })),
    openMistakes: getMistakeNotebook(childId).openCount,
    weakWords: getWeakWords(50, childId).length,
    dueReview: getDailyReviewSummary(childId).count,
    minutes: override.minutes,
    focusSubjectId: override.focus_subject_id || undefined,
  });
  return { plan, override, yesterdayAccuracy: yesterdayAccuracy(childId), isFriday };
}
export function tutorParentView(parentId: string) {
  return kidsOf(parentId).map((k) => ({
    child: k,
    ...miniTutorPlan(k.id),
    subjects: subjectMasteryMap(k.id).subjects.map((s) => ({ id: s.subject_id, name: s.subject_name })),
  }));
}
export function setTutorOverride(parentId: string, childId: string, minutes: number, focusSubjectId: string, note: string) {
  if (!kidsOf(parentId).some((k) => k.id === childId)) return { ok: false as const, error: "الطفل مش في عيلتك" };
  db().prepare(
    `INSERT INTO wow_tutor_overrides (child_id, minutes, focus_subject_id, note, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(child_id) DO UPDATE SET minutes = excluded.minutes,
       focus_subject_id = excluded.focus_subject_id, note = excluded.note, updated_at = excluded.updated_at`
  ).run(childId, Math.max(10, Math.min(90, Math.round(minutes) || 30)),
    String(focusSubjectId || "").slice(0, 80), String(note || "").slice(0, 200), nowIso());
  return { ok: true as const, ...miniTutorPlan(childId) };
}

// --------------------------------------------------- 9 bedtime word story
export function bedtimeStory(childId: string) {
  const child = getChildById(childId);
  const words = getWeakWords(6, childId).map((w) => ({
    word: w.word, meaning_ar: w.meaning_ar, example_en: w.example_en || "",
  })).filter((w) => w.word && w.meaning_ar);
  const story = buildBedtimeStory(child?.name || "بطلنا", words, `${childId}:${dayKey()}`);
  return { ...story, words, fromWeakWords: words.length > 0 };
}
export function completeBedtimeStory(childId: string, words: number) {
  db().prepare(
    `INSERT INTO wow_bedtime_log (child_id, day, words) VALUES (?, ?, ?)
     ON CONFLICT(child_id, day) DO UPDATE SET words = excluded.words`
  ).run(childId, dayKey(), Math.max(0, Math.min(20, Math.round(words) || 0)));
  awardActivityXp(childId, "bedtime-story", 5, dayKey(), 10);
  return { ok: true };
}

// ------------------------------------------------- 10 voice honor announcer
export function honorVoiceBoard(childId: string) {
  const parentId = getChildOwnerParentId(childId) || "";
  const board = honorBoard(parentId);
  const script = honorAnnouncerScript(
    board.children.map((c) => ({
      name: c.child.name, answered: c.answered, accuracy: c.accuracy,
      activeDays: c.activeDays, badges: c.badges, streak: c.streak, level: c.level,
      rank: c.rank, weekScore: c.weekScore, female: c.female,
    })),
    board.weekFrom, board.weekTo
  );
  return { ...board, script };
}

// ------------------------------------------------------------- home peek
export function wowHomePeek(childId: string) {
  const notebook = getMistakeNotebook(childId);
  const words = getWeakWords(6, childId);
  const tutor = miniTutorPlan(childId);
  return {
    openMistakes: notebook.openCount,
    weakWords: words.length,
    tutorTasks: tutor.plan.tasks.length,
    tutorMinutes: tutor.plan.totalMinutes,
    isFriday: tutor.isFriday,
  };
}
export function wowParentView(parentId: string) {
  return {
    voice: voiceParentView(parentId),
    tutor: tutorParentView(parentId),
  };
}
