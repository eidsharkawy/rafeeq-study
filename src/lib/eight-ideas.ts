import crypto from "node:crypto";
import { getAllChildren, getChildById, getDb, getLessonSummary } from "./db";
import { dayKey } from "./dates";
import { awardActivityXp } from "./gamification";
import { getRecoverySummary } from "./points-recovery";
import { parseOptions, visibleFolders, type FolderRow } from "./learning";
import { parseCompanionMode, parseRafiqCharacter, type CompanionMode, type RafiqCharacter } from "./rafiq-companion-core";
import { parseStudentTheme, type StudentThemeId } from "./student-themes";
import { parseGameMode, parseGameModeDb } from "./school-world";
import {
  INACTIVITY_ALERT_DAYS,
  buildLifeExamplePrompt,
  fallbackLifeExample,
  focusCompletionOk,
  isStudyDayKey,
  masteryBand,
  missedStudyDays,
  parseFontScalePref,
  parseThemePref,
  rewardProgress,
  type ExampleLevel,
  type FontScalePref,
  type ParentRewardKind,
  type ThemePref,
} from "./eight-ideas-core";

/**
 * Server side of the eight features. Additive only: lazy CREATE TABLE IF NOT
 * EXISTS, nothing existing is altered. The mistake notebook is fed from
 * recordItemReview (learning.ts) so every quiz/exam/review answer lands in it.
 */

export const EIGHT_IDEAS_DDL = `
  CREATE TABLE IF NOT EXISTS mistake_notebook (
    child_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    folder_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    wrong_count INTEGER NOT NULL DEFAULT 0,
    correct_streak INTEGER NOT NULL DEFAULT 0,
    last_wrong_at TEXT,
    last_correct_at TEXT,
    mastered_at TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, question_id)
  );
  CREATE INDEX IF NOT EXISTS idx_mistakes_child_status ON mistake_notebook(child_id, status);
  CREATE TABLE IF NOT EXISTS focus_sessions (
    id TEXT PRIMARY KEY,
    child_id TEXT NOT NULL,
    planned_min INTEGER NOT NULL,
    day TEXT NOT NULL,
    started_at TEXT NOT NULL,
    completed_at TEXT,
    xp INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_focus_child_day ON focus_sessions(child_id, day);
  CREATE TABLE IF NOT EXISTS parent_rewards (
    id TEXT PRIMARY KEY,
    parent_id TEXT NOT NULL,
    child_id TEXT NOT NULL,
    title TEXT NOT NULL,
    kind TEXT NOT NULL,
    target INTEGER NOT NULL,
    baseline INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    achieved_at TEXT,
    delivered_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_parent_rewards_child ON parent_rewards(child_id, status);
  CREATE TABLE IF NOT EXISTS child_display_prefs (
    child_id TEXT PRIMARY KEY,
    theme TEXT NOT NULL DEFAULT 'light',
    font_scale TEXT NOT NULL DEFAULT 'normal',
    companion TEXT NOT NULL DEFAULT 'full',
    character TEXT NOT NULL DEFAULT 'boy',
    student_theme TEXT NOT NULL DEFAULT 'retro',
    game_mode INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS lesson_life_examples (
    folder_id TEXT NOT NULL,
    level INTEGER NOT NULL,
    content_hash TEXT NOT NULL,
    text TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'gemini',
    created_at TEXT NOT NULL,
    PRIMARY KEY (folder_id, level, content_hash)
  );
`;

let schemaReadyDb: ReturnType<typeof getDb> | null = null;
export function ensureEightIdeasSchema() {
  const currentDb = getDb();
  if (schemaReadyDb === currentDb) return;
  // Additive: preference columns on older databases.
  try {
    const cols = currentDb.prepare("PRAGMA table_info(child_display_prefs)").all() as Array<{ name: string }>;
    if (cols.length && !cols.some((c) => c.name === "companion"))
      currentDb.exec("ALTER TABLE child_display_prefs ADD COLUMN companion TEXT NOT NULL DEFAULT 'full'");
    if (cols.length && !cols.some((c) => c.name === "character"))
      currentDb.exec("ALTER TABLE child_display_prefs ADD COLUMN character TEXT NOT NULL DEFAULT 'boy'");
    if (cols.length && !cols.some((c) => c.name === "student_theme"))
      currentDb.exec("ALTER TABLE child_display_prefs ADD COLUMN student_theme TEXT NOT NULL DEFAULT 'retro'");
    if (cols.length && !cols.some((c) => c.name === "game_mode"))
      currentDb.exec("ALTER TABLE child_display_prefs ADD COLUMN game_mode INTEGER NOT NULL DEFAULT 0");
  } catch { /* table not created yet — the DDL below creates it with the columns */ }
  currentDb.exec(EIGHT_IDEAS_DDL);
  schemaReadyDb = currentDb;
}
function db() {
  ensureEightIdeasSchema();
  return getDb();
}
const nowIso = () => new Date().toISOString();

// ================================================================ 1. دفتر الأخطاء

/** Seed the notebook once from existing review history (lapses = past mistakes). */
function backfillMistakes(childId: string) {
  const d = db();
  const seeded = d
    .prepare("SELECT value FROM app_settings WHERE key = ?")
    .get(`mistakes_backfilled:${childId}`) as { value: string } | undefined;
  if (seeded) return;
  try {
    const rows = d
      .prepare(
        `SELECT ir.item_id, ir.lapses, ir.last_result, ir.reps, q.folder_id
         FROM item_reviews ir JOIN questions q ON q.id = ir.item_id
         WHERE ir.child_id = ? AND ir.item_type = 'question' AND ir.lapses > 0`
      )
      .all(childId) as Array<{ item_id: string; lapses: number; last_result: number; reps: number; folder_id: string }>;
    const now = nowIso();
    const insert = d.prepare(
      `INSERT OR IGNORE INTO mistake_notebook (child_id, question_id, folder_id, status, wrong_count, correct_streak, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const r of rows) {
      const streak = r.last_result === 1 ? Math.min(Number(r.reps || 0), 2) : 0;
      insert.run(childId, r.item_id, r.folder_id, streak >= 2 ? "mastered" : "open", Number(r.lapses), streak, now);
    }
  } catch {
    /* item_reviews may not exist yet on a brand-new DB */
  }
  d.prepare("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, '1', ?)").run(
    `mistakes_backfilled:${childId}`,
    nowIso()
  );
}

interface MistakeRow {
  question_id: string;
  folder_id: string;
  status: string;
  wrong_count: number;
  correct_streak: number;
  prompt: string;
  question_type: string;
  options_json: string;
  correct_answer: string;
  explanation_ar: string;
}

export function getMistakeNotebook(childId: string) {
  backfillMistakes(childId);
  const d = db();
  const folders = visibleFolders(childId);
  const byId = new Map(folders.map((f) => [f.id, f]));
  const visibleIds = new Set(folders.map((f) => f.id));
  const rows = d
    .prepare(
      `SELECT m.question_id, m.folder_id, m.status, m.wrong_count, m.correct_streak,
              q.prompt, q.question_type, q.options_json, q.correct_answer, q.explanation_ar
       FROM mistake_notebook m JOIN questions q ON q.id = m.question_id
       WHERE m.child_id = ? ORDER BY m.wrong_count DESC, m.updated_at DESC`
    )
    .all(childId) as unknown as MistakeRow[];

  const ancestor = (folderId: string, kind: string): FolderRow | null => {
    let cur = byId.get(folderId);
    let guard = 0;
    while (cur && guard++ < 20) {
      if (cur.kind === kind) return cur;
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
    return null;
  };

  const items = rows
    .filter((r) => visibleIds.has(r.folder_id))
    .map((r) => {
      const lesson = byId.get(r.folder_id);
      const subject = ancestor(r.folder_id, "subject");
      return {
        question_id: r.question_id,
        folder_id: r.folder_id,
        lesson_name: lesson?.name || "",
        subject_id: subject?.id || "",
        subject_name: subject?.name || lesson?.name || "",
        subject_type: subject?.subject_type || lesson?.subject_type || "other",
        status: r.status === "mastered" ? ("mastered" as const) : ("open" as const),
        wrong_count: Number(r.wrong_count || 0),
        correct_streak: Number(r.correct_streak || 0),
        question: {
          id: r.question_id,
          question_type: r.question_type,
          prompt: r.prompt,
          options: parseOptions(r.options_json),
        },
        correct_answer: r.correct_answer,
        explanation_ar: r.explanation_ar || "",
      };
    });
  const recovery = getRecoverySummary(childId);
  for (const i of items) (i as { pending_points?: number }).pending_points = recovery.byQuestion[i.question_id] || 0;
  const open = items.filter((i) => i.status === "open");
  const mastered = items.filter((i) => i.status === "mastered");
  const subjects = new Map<string, { subject_id: string; subject_name: string; open: number; mastered: number }>();
  for (const i of items) {
    const key = i.subject_id || i.subject_name;
    const s = subjects.get(key) || { subject_id: i.subject_id, subject_name: i.subject_name, open: 0, mastered: 0 };
    if (i.status === "open") s.open += 1;
    else s.mastered += 1;
    subjects.set(key, s);
  }
  // Recovery queue: every visible question still carrying pending
  // points, open or (legacy) mastered. The banner counter is derived
  // from this exact queue so the promised points are always reachable
  // from the recovery-test button — never stranded on questions the
  // page cannot show (2026-12-14 bug).
  const recoveryQueue = items.filter((i) => ((i as { pending_points?: number }).pending_points || 0) > 0);
  const queuePendingPoints = recoveryQueue.reduce(
    (sum, i) => sum + ((i as { pending_points?: number }).pending_points || 0),
    0
  );
  return {
    recovery: {
      pendingPoints: queuePendingPoints,
      pendingQuestions: recoveryQueue.length,
      pointsPerMistake: recovery.pointsPerMistake,
      recoveredToday: recovery.recoveredToday,
    },
    openCount: open.length,
    masteredCount: mastered.length,
    subjects: [...subjects.values()].sort((a, b) => b.open - a.open),
    open,
    mastered: mastered.slice(0, 50),
    recoveryQueue,
  };
}

// ================================================================ 2. خريطة الضعف + 7. الغياب

export function getWeaknessMap(childId: string) {
  const d = db();
  const folders = visibleFolders(childId);
  const byId = new Map(folders.map((f) => [f.id, f]));
  let reviewRows: Array<{ folder_id: string; last_result: number }> = [];
  try {
    reviewRows = d
      .prepare(
        `SELECT q.folder_id, ir.last_result FROM item_reviews ir
         JOIN questions q ON q.id = ir.item_id
         WHERE ir.child_id = ? AND ir.item_type = 'question'`
      )
      .all(childId) as Array<{ folder_id: string; last_result: number }>;
  } catch {
    reviewRows = [];
  }
  const openMistakes = new Map<string, number>();
  for (const r of d
    .prepare("SELECT folder_id, COUNT(*) AS n FROM mistake_notebook WHERE child_id = ? AND status = 'open' GROUP BY folder_id")
    .all(childId) as Array<{ folder_id: string; n: number }>) {
    openMistakes.set(r.folder_id, Number(r.n));
  }

  const stats = new Map<string, { attempted: number; correct: number; mistakes: number }>();
  const bump = (folderId: string, correct: boolean | null, mistakes: number) => {
    let cur: FolderRow | undefined = byId.get(folderId);
    let guard = 0;
    while (cur && guard++ < 20) {
      if (cur.kind === "subject" || cur.kind === "unit") {
        const s = stats.get(cur.id) || { attempted: 0, correct: 0, mistakes: 0 };
        if (correct !== null) {
          s.attempted += 1;
          if (correct) s.correct += 1;
        }
        s.mistakes += mistakes;
        stats.set(cur.id, s);
      }
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
  };
  for (const r of reviewRows) if (byId.has(r.folder_id)) bump(r.folder_id, r.last_result === 1, 0);
  for (const [folderId, n] of openMistakes) if (byId.has(folderId)) bump(folderId, null, n);

  const subjects = folders
    .filter((f) => f.kind === "subject")
    .map((subject) => {
      const units = folders
        .filter((f) => f.kind === "unit" && isDescendant(f, subject.id, byId))
        .map((u) => unitView(u, stats.get(u.id)));
      const s = stats.get(subject.id) || { attempted: 0, correct: 0, mistakes: 0 };
      return {
        id: subject.id,
        name: subject.name,
        subject_type: subject.subject_type,
        attempted: s.attempted,
        pct: s.attempted ? Math.round((s.correct / s.attempted) * 100) : null,
        band: masteryBand(s.attempted, s.correct),
        openMistakes: s.mistakes,
        units: units.sort((a, b) => bandRank(a.band) - bandRank(b.band) || (a.pct ?? 101) - (b.pct ?? 101)),
      };
    })
    .sort((a, b) => bandRank(a.band) - bandRank(b.band) || (a.pct ?? 101) - (b.pct ?? 101));
  return { subjects };
}

function bandRank(band: string): number {
  return band === "weak" ? 0 : band === "medium" ? 1 : band === "strong" ? 2 : 3;
}
function isDescendant(f: FolderRow, ancestorId: string, byId: Map<string, FolderRow>): boolean {
  let cur: FolderRow | undefined = f;
  let guard = 0;
  while (cur && guard++ < 20) {
    if (cur.parent_id === ancestorId) return true;
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  return false;
}
function unitView(
  u: FolderRow,
  s: { attempted: number; correct: number; mistakes: number } | undefined
) {
  const attempted = s?.attempted ?? 0;
  const correct = s?.correct ?? 0;
  return {
    id: u.id,
    name: u.name,
    attempted,
    pct: attempted ? Math.round((correct / attempted) * 100) : null,
    band: masteryBand(attempted, correct),
    openMistakes: s?.mistakes ?? 0,
  };
}

export function getInactivity(childId: string) {
  const d = db();
  const child = getChildById(childId);
  const days = new Set(
    (d.prepare("SELECT DISTINCT day FROM xp_events WHERE child_id = ?").all(childId) as Array<{ day: string }>).map(
      (r) => r.day
    )
  );
  const createdDay = child?.created_at ? dayKey(new Date(child.created_at)) : null;
  const missed = missedStudyDays(dayKey(), days, createdDay);
  const lastActive = [...days].sort().pop() || null;
  return {
    missedStudyDays: missed,
    alert: missed >= INACTIVITY_ALERT_DAYS,
    lastActiveDay: lastActive,
  };
}

// ================================================================ 4. مؤقت التركيز

export function startFocusSession(childId: string, plannedMin: number) {
  const id = crypto.randomUUID();
  db()
    .prepare("INSERT INTO focus_sessions (id, child_id, planned_min, day, started_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, childId, plannedMin, dayKey(), nowIso());
  return { id, plannedMin };
}

export function completeFocusSession(childId: string, sessionId: string) {
  const d = db();
  const row = d
    .prepare("SELECT planned_min, started_at, completed_at FROM focus_sessions WHERE id = ? AND child_id = ?")
    .get(sessionId, childId) as { planned_min: number; started_at: string; completed_at: string | null } | undefined;
  if (!row) return { ok: false as const, error: "الجلسة مش موجودة" };
  if (row.completed_at) return { ok: true as const, already: true, xp: 0 };
  const elapsedSec = (Date.now() - new Date(row.started_at).getTime()) / 1000;
  if (!focusCompletionOk(Number(row.planned_min), elapsedSec)) {
    return { ok: false as const, error: "لسه وقت التركيز ما خلصش" };
  }
  const xp = awardActivityXp(childId, "focus", Number(row.planned_min) >= 25 ? 15 : 10, sessionId);
  d.prepare("UPDATE focus_sessions SET completed_at = ?, xp = ? WHERE id = ?").run(nowIso(), xp, sessionId);
  return { ok: true as const, already: false, xp };
}

export function getFocusStats(childId: string) {
  const d = db();
  const today = d
    .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(planned_min),0) AS mins FROM focus_sessions WHERE child_id = ? AND day = ? AND completed_at IS NOT NULL")
    .get(childId, dayKey()) as { n: number; mins: number };
  const total = d
    .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(planned_min),0) AS mins FROM focus_sessions WHERE child_id = ? AND completed_at IS NOT NULL")
    .get(childId) as { n: number; mins: number };
  return {
    todayCount: Number(today.n || 0),
    todayMinutes: Number(today.mins || 0),
    totalCount: Number(total.n || 0),
    totalMinutes: Number(total.mins || 0),
  };
}

// ================================================================ 5. مكافآت ولي الأمر

function rewardCurrent(childId: string, kind: ParentRewardKind, createdAt: string): number {
  const d = db();
  if (kind === "stars") {
    const row = d
      .prepare("SELECT COALESCE(SUM(stars_earned),0) AS s FROM practice_sessions WHERE child_id = ?")
      .get(childId) as { s: number };
    return Number(row.s || 0);
  }
  const fromDay = dayKey(new Date(createdAt));
  const rows = d
    .prepare("SELECT DISTINCT day FROM xp_events WHERE child_id = ? AND day >= ?")
    .all(childId, fromDay) as Array<{ day: string }>;
  return rows.filter((r) => isStudyDayKey(r.day)).length;
}

interface RewardRow {
  id: string;
  parent_id: string;
  child_id: string;
  title: string;
  kind: string;
  target: number;
  baseline: number;
  status: string;
  created_at: string;
  achieved_at: string | null;
  delivered_at: string | null;
}

function rewardView(r: RewardRow) {
  const kind: ParentRewardKind = r.kind === "study_days" ? "study_days" : "stars";
  const current = rewardCurrent(r.child_id, kind, r.created_at);
  const progress = rewardProgress(kind, Number(r.target), Number(r.baseline), current);
  let status = r.status;
  if (status === "active" && progress.achieved) {
    status = "achieved";
    db()
      .prepare("UPDATE parent_rewards SET status = 'achieved', achieved_at = COALESCE(achieved_at, ?) WHERE id = ?")
      .run(nowIso(), r.id);
  }
  return {
    id: r.id,
    child_id: r.child_id,
    title: r.title,
    kind,
    target: progress.target,
    done: progress.done,
    pct: progress.pct,
    achieved: progress.achieved || status === "achieved" || status === "delivered",
    status,
    created_at: r.created_at,
    delivered_at: r.delivered_at,
  };
}

export function createParentReward(
  parentId: string,
  childId: string,
  input: { title: string; kind: ParentRewardKind; target: number }
) {
  const id = crypto.randomUUID();
  const createdAt = nowIso();
  const baseline = input.kind === "stars" ? rewardCurrent(childId, "stars", createdAt) : 0;
  db()
    .prepare(
      `INSERT INTO parent_rewards (id, parent_id, child_id, title, kind, target, baseline, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`
    )
    .run(id, parentId, childId, input.title, input.kind, input.target, baseline, createdAt);
  return getParentReward(id);
}

export function getParentReward(id: string) {
  const row = db().prepare("SELECT * FROM parent_rewards WHERE id = ?").get(id) as RewardRow | undefined;
  return row ? rewardView(row) : null;
}

export function listParentRewardsForChild(childId: string) {
  const rows = db()
    .prepare("SELECT * FROM parent_rewards WHERE child_id = ? AND status != 'cancelled' ORDER BY created_at DESC")
    .all(childId) as unknown as RewardRow[];
  return rows.map(rewardView);
}

export function updateParentReward(id: string, action: "delivered" | "cancelled") {
  const d = db();
  if (action === "delivered") {
    d.prepare("UPDATE parent_rewards SET status = 'delivered', delivered_at = ? WHERE id = ? AND status IN ('active','achieved')").run(nowIso(), id);
  } else {
    d.prepare("UPDATE parent_rewards SET status = 'cancelled' WHERE id = ? AND status != 'delivered'").run(id);
  }
  return getParentReward(id);
}

// ================================================================ 8. تفضيلات العرض

export interface DisplayPrefs {
  theme: ThemePref;
  fontScale: FontScalePref;
  /** Floating Rafiq companion: full / mini / hidden, saved per child. */
  companion: CompanionMode;
  /** Companion character: boy (رفيق, default) or girl (رفيقة). */
  character: RafiqCharacter;
  /** Student visual & character theme: retro (default) / cartoon / anime. */
  studentTheme: StudentThemeId;
  /** Optional School-world game mode preference, saved per child. */
  gameMode: boolean;
}

export function getDisplayPrefs(childId: string): DisplayPrefs {
  const row = db()
    .prepare("SELECT theme, font_scale, companion, character, student_theme, game_mode FROM child_display_prefs WHERE child_id = ?")
    .get(childId) as
    | { theme: string; font_scale: string; companion: string; character: string; student_theme?: string; game_mode?: number }
    | undefined;
  // No prefs row yet: derive رفيق/رفيقة from the student's gender (phase 1).
  // An existing row (incl. a manual character change) always wins.
  let derivedCharacter: string | undefined;
  if (!row) {
    try {
      const kid = db().prepare("SELECT gender FROM children WHERE id = ?").get(childId) as
        | { gender?: string | null }
        | undefined;
      if (kid?.gender === "boy" || kid?.gender === "girl") derivedCharacter = kid.gender;
    } catch { /* older DB without gender column */ }
  }
  return {
    theme: parseThemePref(row?.theme),
    fontScale: parseFontScalePref(row?.font_scale),
    companion: parseCompanionMode(row?.companion),
    character: parseRafiqCharacter(row?.character ?? derivedCharacter),
    studentTheme: parseStudentTheme(row?.student_theme),
    gameMode: parseGameModeDb(row?.game_mode),
  };
}

export function setDisplayPrefs(childId: string, prefs: Partial<DisplayPrefs>): DisplayPrefs {
  const current = getDisplayPrefs(childId);
  const next: DisplayPrefs = {
    theme: prefs.theme !== undefined ? parseThemePref(prefs.theme) : current.theme,
    fontScale: prefs.fontScale !== undefined ? parseFontScalePref(prefs.fontScale) : current.fontScale,
    companion: prefs.companion !== undefined ? parseCompanionMode(prefs.companion) : current.companion,
    character: prefs.character !== undefined ? parseRafiqCharacter(prefs.character) : current.character,
    studentTheme: prefs.studentTheme !== undefined ? parseStudentTheme(prefs.studentTheme) : current.studentTheme,
    gameMode: prefs.gameMode !== undefined ? parseGameMode(prefs.gameMode) : current.gameMode,
  };
  db()
    .prepare(
      `INSERT INTO child_display_prefs (child_id, theme, font_scale, companion, character, student_theme, game_mode, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(child_id) DO UPDATE SET theme = excluded.theme, font_scale = excluded.font_scale, companion = excluded.companion, character = excluded.character, student_theme = excluded.student_theme, game_mode = excluded.game_mode, updated_at = excluded.updated_at`
    )
    .run(childId, next.theme, next.fontScale, next.companion, next.character, next.studentTheme, next.gameMode ? 1 : 0, nowIso());
  return next;
}

// ================================================================ 6. مثال من الحياة

export async function getLifeExample(folderId: string, level: ExampleLevel) {
  const d = db();
  const folder = d.prepare("SELECT name FROM folders WHERE id = ?").get(folderId) as { name: string } | undefined;
  const record = getLessonSummary(folderId);
  if (!folder || !record) return { ok: false as const, error: "لازم يكون فيه شرح للدرس الأول" };
  const content = record.content;
  const summaryText = [
    content.idea,
    ...(content.rules || []).map((r) => `${r.name}: ${r.statement}`),
    ...(content.examples || []).map((e) => [e.problem, ...(e.steps || []), e.answer].filter(Boolean).join(" ")),
  ]
    .filter(Boolean)
    .join("\n");
  const hash = crypto.createHash("sha256").update(summaryText).digest("hex").slice(0, 32);
  const cached = d
    .prepare("SELECT text, source FROM lesson_life_examples WHERE folder_id = ? AND level = ? AND content_hash = ?")
    .get(folderId, level, hash) as { text: string; source: string } | undefined;
  if (cached) return { ok: true as const, text: cached.text, source: cached.source, level };

  let text = "";
  let source = "fallback";
  try {
    const { generateContentWithRetry, getConfiguredApiKeys, getExtractModel } = await import("./gemini");
    if (getConfiguredApiKeys().length > 0) {
      const { text: generated } = await generateContentWithRetry(
        getExtractModel(),
        {
          contents: buildLifeExamplePrompt({ lessonName: folder.name, summaryText, level }),
          config: { temperature: 0.3, maxOutputTokens: 400 },
        },
        20000
      );
      const clean = String(generated || "").replace(/[*_`#]/g, "").trim().slice(0, 1500);
      if (clean.length >= 30) {
        text = clean;
        source = "gemini";
      }
    }
  } catch {
    /* fall through to the deterministic fallback */
  }
  if (!text) text = fallbackLifeExample(content, level);
  if (!text) return { ok: false as const, error: "مفيش محتوى كفاية في الشرح" };
  if (source === "gemini") {
    d.prepare(
      `INSERT OR REPLACE INTO lesson_life_examples (folder_id, level, content_hash, text, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(folderId, level, hash, text, source, nowIso());
  }
  return { ok: true as const, text, source, level };
}

// ================================================================ لوحة ولي الأمر

export function getParentInsights(parentId: string) {
  const children = getAllChildren(parentId);
  return {
    children: children.map((child) => ({
      id: child.id,
      name: child.name,
      avatar: child.avatar,
      inactivity: getInactivity(child.id),
      weakness: getWeaknessMap(child.id),
      rewards: listParentRewardsForChild(child.id),
      mistakesOpen: getMistakeNotebook(child.id).openCount,
      focus: getFocusStats(child.id),
    })),
  };
}
