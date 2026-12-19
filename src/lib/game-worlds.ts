import { firstNameOf } from "@/lib/child-profile-core";
import { getChildById, getDb, getQuestionsByFolder } from "@/lib/db";
import { getMistakeNotebook } from "@/lib/eight-ideas";
import {
  awardGame3dXp,
  goldenSubjectsForChild,
  isAnswerCorrect,
  pickGameQuestion,
  shuffleOptions,
  toPublicQuestion,
  type GoldenSubject,
  type PublicGameQuestion,
} from "@/lib/game3d";
import { getGamificationSummary } from "@/lib/gamification";
import { gameFamilyForChild, type GameFamily } from "@/lib/game-students";
import { childCanSeeItem, recordItemReview } from "@/lib/learning";

/**
 * «مختبر حي» — the living science lab world (game-worlds).
 *
 * Three experiment stations, each bound to a distinct real science question
 * from the student's own visible science subjects. Grading, stars, XP and
 * progress are server-only: public payloads never carry the correct answer
 * or the explanation. The mistake cave reuses the student's mistake
 * notebook (science entries only); fixing one tames its pet exactly once.
 */

export const WORLD_ID = "science-lab";

export type ScienceStationKind = "heat" | "states" | "energy";

export interface ScienceStationDef {
  id: string;
  kind: ScienceStationKind;
  title: string;
  instruction: string;
}

export const SCIENCE_STATIONS: readonly ScienceStationDef[] = [
  {
    id: "heat",
    kind: "heat",
    title: "محطة الحرارة والجسيمات",
    instruction:
      "سخّن المادة ببطء وراقب مقياس الحرارة وحركة الجسيمات: كلما ارتفعت الحرارة ازدادت سرعة الجسيمات وتباعدت. جرّب بنفسك ثم أجب عن سؤال التجربة.",
  },
  {
    id: "states",
    kind: "states",
    title: "محطة حالات المادة",
    instruction:
      "بدّل بين التسخين والتبريد ولاحظ كيف تتحول المادة بين الصلبة والسائلة والغازية، وكيف يتغير ترتيب الجسيمات في كل حالة. جرّب بنفسك ثم أجب عن سؤال التجربة.",
  },
  {
    id: "energy",
    kind: "energy",
    title: "محطة الطاقة الداخلية",
    instruction:
      "زوّد المادة بالطاقة أو اسحبها منها وراقب طاقتها الداخلية وحركتها: الطاقة المكتسبة ترفع حركة الجسيمات، وفقدانها يهدّئها. جرّب بنفسك ثم أجب عن سؤال التجربة.",
  },
];

/** A subject folder counts as science by its type or by its name. */
export function isScienceSubject(subject: { name: string; subjectType: string }): boolean {
  if (subject.subjectType === "science") return true;
  const name = String(subject.name || "");
  return name.includes("علوم") || /science/i.test(name);
}

/** Stars for a completed station: fewer wrong attempts, more stars (1..3). */
export function starsForAttempts(attempts: number): number {
  return Math.max(1, 3 - Math.min(Math.max(0, attempts), 2));
}

export function scienceSubjectsForChild(childId: string): GoldenSubject[] {
  return goldenSubjectsForChild(childId).filter(isScienceSubject);
}

interface ScienceQuestionRow {
  id: string;
  question_type: "mcq" | "true_false" | "fill_blank";
  prompt: string;
  options: string[];
  correct_answer: string;
}

/** All questions under the student's visible science subjects (server-side only). */
function scienceQuestionsForChild(childId: string): ScienceQuestionRow[] {
  const out: ScienceQuestionRow[] = [];
  const seen = new Set<string>();
  for (const subject of scienceSubjectsForChild(childId)) {
    for (const q of getQuestionsByFolder(subject.id)) {
      if (seen.has(q.id)) continue;
      seen.add(q.id);
      out.push({
        id: q.id,
        question_type: q.question_type,
        prompt: q.prompt,
        options: q.options,
        correct_answer: q.correct_answer,
      });
    }
  }
  return out;
}

function isScienceQuestionForChild(childId: string, questionId: string): boolean {
  return scienceQuestionsForChild(childId).some((q) => q.id === questionId);
}

/**
 * Bind each station to a distinct playable science question of the student.
 * A station with no remaining question gets `null` (rendered locked).
 */
function stationQuestions(childId: string): Map<string, PublicGameQuestion | null> {
  const pool = scienceQuestionsForChild(childId);
  const used = new Set<string>();
  const bound = new Map<string, PublicGameQuestion | null>();
  for (const station of SCIENCE_STATIONS) {
    const picked = pickGameQuestion(pool.filter((q) => !used.has(q.id)));
    if (!picked) {
      bound.set(station.id, null);
      continue;
    }
    used.add(picked.id);
    const options =
      picked.question_type === "mcq" ? shuffleOptions(picked.options) : picked.options;
    bound.set(station.id, toPublicQuestion({ ...picked, options }));
  }
  return bound;
}

// ---------------------------------------------------------------------------
// Persistent progress + pets (lazy schema, same pattern as golden-slice)
// ---------------------------------------------------------------------------

export interface WorldStationProgress {
  stationId: string;
  attempts: number;
  stars: number;
  completedAt: string | null;
}

export interface WorldProgress {
  stations: WorldStationProgress[];
  completedCount: number;
  totalStars: number;
}

export interface WorldPet {
  questionId: string;
  tamedAt: string;
}

let schemaReadyDb: ReturnType<typeof getDb> | null = null;

export function ensureGameWorldsSchema() {
  const currentDb = getDb();
  if (schemaReadyDb === currentDb) return;
  currentDb.exec(`
    CREATE TABLE IF NOT EXISTS game_world_progress (
      child_id TEXT NOT NULL,
      world_id TEXT NOT NULL,
      station_id TEXT NOT NULL,
      attempts INT NOT NULL DEFAULT 0,
      stars INT NOT NULL DEFAULT 0,
      completed_at TEXT,
      PRIMARY KEY (child_id, world_id, station_id)
    );
    CREATE TABLE IF NOT EXISTS game_world_pets (
      child_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      tamed_at TEXT NOT NULL,
      PRIMARY KEY (child_id, question_id)
    );
    CREATE INDEX IF NOT EXISTS idx_game_world_progress_child ON game_world_progress(child_id, world_id);
    CREATE INDEX IF NOT EXISTS idx_game_world_pets_child ON game_world_pets(child_id, tamed_at);
  `);
  schemaReadyDb = currentDb;
}

export function getWorldProgress(childId: string): WorldProgress {
  ensureGameWorldsSchema();
  const rows = getDb()
    .prepare(
      "SELECT station_id, attempts, stars, completed_at FROM game_world_progress WHERE child_id = ? AND world_id = ?"
    )
    .all(childId, WORLD_ID) as Array<{
    station_id: string;
    attempts: number;
    stars: number;
    completed_at: string | null;
  }>;
  const byStation = new Map(rows.map((r) => [r.station_id, r]));
  const stations: WorldStationProgress[] = SCIENCE_STATIONS.map((s) => {
    const row = byStation.get(s.id);
    return {
      stationId: s.id,
      attempts: Number(row?.attempts || 0),
      stars: Number(row?.stars || 0),
      completedAt: row?.completed_at || null,
    };
  });
  return {
    stations,
    completedCount: stations.filter((s) => s.completedAt).length,
    totalStars: stations.reduce((sum, s) => sum + s.stars, 0),
  };
}

function stationProgress(childId: string, stationId: string): WorldStationProgress {
  return (
    getWorldProgress(childId).stations.find((s) => s.stationId === stationId) || {
      stationId,
      attempts: 0,
      stars: 0,
      completedAt: null,
    }
  );
}

export function listWorldPets(childId: string): WorldPet[] {
  ensureGameWorldsSchema();
  const rows = getDb()
    .prepare(
      "SELECT question_id, tamed_at FROM game_world_pets WHERE child_id = ? ORDER BY tamed_at ASC, question_id ASC"
    )
    .all(childId) as Array<{ question_id: string; tamed_at: string }>;
  return rows.map((r) => ({ questionId: r.question_id, tamedAt: r.tamed_at }));
}

/** Tame once per (student, question); repeats return the existing pet. */
function tameWorldPet(
  childId: string,
  questionId: string
): { pet: WorldPet; created: boolean } {
  ensureGameWorldsSchema();
  const tamedAt = new Date().toISOString();
  const result = getDb()
    .prepare(
      "INSERT OR IGNORE INTO game_world_pets (child_id, question_id, tamed_at) VALUES (?, ?, ?)"
    )
    .run(childId, questionId, tamedAt);
  const row = getDb()
    .prepare(
      "SELECT question_id, tamed_at FROM game_world_pets WHERE child_id = ? AND question_id = ?"
    )
    .get(childId, questionId) as { question_id: string; tamed_at: string };
  return {
    pet: { questionId: row.question_id, tamedAt: row.tamed_at },
    created: Number(result.changes) > 0,
  };
}

// ---------------------------------------------------------------------------
// Station answers
// ---------------------------------------------------------------------------

export type WorldAnswerResult =
  | { ok: false; status: number; error: string }
  | {
      ok: true;
      correct: boolean;
      correctAnswer: string;
      explanation: string;
      xpEarned: number;
      xpTotal: number;
      xpToday: number;
      stars: number;
      attempts: number;
      progress: WorldProgress;
      completedCount: number;
      totalStations: number;
    };

/**
 * Grade one station answer on the server. The question must be one of the
 * student's own visible science questions. A wrong answer bumps the station
 * attempts; a correct answer completes the station with
 * stars = max(1, 3 - min(attempts, 2)) and awards the usual game3d XP.
 */
export function submitWorldAnswer(
  childId: string,
  stationId: string,
  questionId: string,
  choice: string
): WorldAnswerResult {
  const sid = String(stationId || "").trim();
  const qid = String(questionId || "").trim();
  if (!sid || !qid || !String(choice || "").trim()) {
    return { ok: false, status: 400, error: "بيانات الإجابة غير مكتملة" };
  }
  const station = SCIENCE_STATIONS.find((s) => s.id === sid);
  if (!station) {
    return { ok: false, status: 404, error: "المحطة غير موجودة" };
  }
  if (!childCanSeeItem(childId, "question", qid)) {
    return { ok: false, status: 403, error: "غير مصرح بالوصول لهذا السؤال" };
  }
  if (!isScienceQuestionForChild(childId, qid)) {
    return { ok: false, status: 403, error: "السؤال ده مش من أسئلة العلوم بتاعتك" };
  }
  const row = getDb()
    .prepare("SELECT id, correct_answer, explanation_ar FROM questions WHERE id = ?")
    .get(qid) as { id: string; correct_answer: string; explanation_ar: string } | undefined;
  if (!row) {
    return { ok: false, status: 404, error: "السؤال غير موجود" };
  }

  ensureGameWorldsSchema();
  const correct = isAnswerCorrect(choice, row.correct_answer);
  const before = stationProgress(childId, sid);
  const summary = () => getGamificationSummary(childId);

  if (before.completedAt) {
    // Already completed: report the stored result, never re-grade progress/XP.
    const s = summary();
    return {
      ok: true,
      correct,
      correctAnswer: row.correct_answer,
      explanation: row.explanation_ar || "",
      xpEarned: 0,
      xpTotal: s.xpTotal,
      xpToday: s.xpToday,
      stars: before.stars,
      attempts: before.attempts,
      progress: getWorldProgress(childId),
      completedCount: getWorldProgress(childId).completedCount,
      totalStations: SCIENCE_STATIONS.length,
    };
  }

  let attempts = before.attempts;
  let stars = 0;
  let xpEarned = 0;
  if (!correct) {
    attempts += 1;
    getDb()
      .prepare(
        `INSERT INTO game_world_progress (child_id, world_id, station_id, attempts, stars, completed_at)
         VALUES (?, ?, ?, ?, 0, NULL)
         ON CONFLICT(child_id, world_id, station_id) DO UPDATE SET attempts = excluded.attempts`
      )
      .run(childId, WORLD_ID, sid, attempts);
  } else {
    stars = starsForAttempts(attempts);
    getDb()
      .prepare(
        `INSERT INTO game_world_progress (child_id, world_id, station_id, attempts, stars, completed_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(child_id, world_id, station_id) DO UPDATE SET stars = excluded.stars, completed_at = excluded.completed_at`
      )
      .run(childId, WORLD_ID, sid, attempts, stars, new Date().toISOString());
    xpEarned = awardGame3dXp(childId, row.id, true);
  }

  const progress = getWorldProgress(childId);
  const s = summary();
  return {
    ok: true,
    correct,
    correctAnswer: row.correct_answer,
    explanation: row.explanation_ar || "",
    xpEarned,
    xpTotal: s.xpTotal,
    xpToday: s.xpToday,
    stars,
    attempts,
    progress,
    completedCount: progress.completedCount,
    totalStations: SCIENCE_STATIONS.length,
  };
}

// ---------------------------------------------------------------------------
// Mistake cave (كهف الأخطاء)
// ---------------------------------------------------------------------------

export interface ScienceCaveMission {
  question: PublicGameQuestion;
  subjectName: string;
  pendingPoints: number;
}

function isScienceNotebookItem(item: {
  subject_name?: string;
  subject_type?: string;
}): boolean {
  if (item.subject_type === "science") return true;
  const name = String(item.subject_name || "");
  return name.includes("علوم") || /science/i.test(name);
}

/**
 * The next open science mistake from the student's notebook whose pet is not
 * tamed yet. Public payload only — no answer, no explanation.
 */
export function pickScienceCaveMission(childId: string): ScienceCaveMission | null {
  const notebook = getMistakeNotebook(childId);
  const tamed = new Set(listWorldPets(childId).map((p) => p.questionId));
  for (const item of notebook.open) {
    if (!isScienceNotebookItem(item)) continue;
    if (tamed.has(item.question_id)) continue;
    const picked = pickGameQuestion([
      {
        id: item.question.id,
        question_type: item.question.question_type as "mcq" | "true_false" | "fill_blank",
        prompt: item.question.prompt,
        options: item.question.options,
        // Server-side only, used to validate playability; stripped below.
        correct_answer: item.correct_answer,
      },
    ]);
    if (!picked) continue;
    const options =
      picked.question_type === "mcq" ? shuffleOptions(picked.options) : picked.options;
    return {
      question: toPublicQuestion({ ...picked, options }),
      subjectName: item.subject_name || "",
      pendingPoints: Number((item as { pending_points?: number }).pending_points || 0),
    };
  }
  return null;
}

export type CaveAnswerResult =
  | { ok: false; status: number; error: string }
  | {
      ok: true;
      correct: boolean;
      correctAnswer: string;
      explanation: string;
      xpEarned: number;
      xpTotal: number;
      xpToday: number;
      recoveredPoints: number;
      pendingPoints: number;
      petTamed: boolean;
      pet: WorldPet | null;
      pets: WorldPet[];
      nextCaveMission: ScienceCaveMission | null;
    };

/**
 * Grade one cave answer on the server (golden-slice pattern). The question
 * must be an open science entry in the student's own mistake notebook; a
 * correct answer records the review, awards game3d XP and tames the pet
 * exactly once.
 */
export function submitCaveAnswer(
  childId: string,
  questionId: string,
  choice: string
): CaveAnswerResult {
  const qid = String(questionId || "").trim();
  if (!qid || !String(choice || "").trim()) {
    return { ok: false, status: 400, error: "بيانات الإجابة غير مكتملة" };
  }
  if (!childCanSeeItem(childId, "question", qid)) {
    return { ok: false, status: 403, error: "غير مصرح بالوصول لهذا السؤال" };
  }
  const notebook = getMistakeNotebook(childId);
  const entry = notebook.open.find((i) => i.question_id === qid);
  if (!entry) {
    return { ok: false, status: 409, error: "السؤال ده مش مفتوح في دفتر أخطائك دلوقتي" };
  }
  if (!isScienceNotebookItem(entry)) {
    return { ok: false, status: 403, error: "كهف الأخطاء هنا لأسئلة العلوم بس" };
  }
  const row = getDb()
    .prepare("SELECT id, correct_answer, explanation_ar FROM questions WHERE id = ?")
    .get(qid) as { id: string; correct_answer: string; explanation_ar: string } | undefined;
  if (!row) {
    return { ok: false, status: 404, error: "السؤال غير موجود" };
  }

  const correct = isAnswerCorrect(choice, row.correct_answer);
  const recovery = recordItemReview(childId, "question", row.id, correct, "mistakes");
  const xpEarned = awardGame3dXp(childId, row.id, correct);
  let pet: WorldPet | null = null;
  let petTamed = false;
  if (correct) {
    const tamed = tameWorldPet(childId, row.id);
    pet = tamed.pet;
    petTamed = tamed.created;
  }
  const summary = getGamificationSummary(childId);
  return {
    ok: true,
    correct,
    correctAnswer: row.correct_answer,
    explanation: row.explanation_ar || "",
    xpEarned,
    xpTotal: summary.xpTotal,
    xpToday: summary.xpToday,
    recoveredPoints: recovery.recoveredPoints,
    pendingPoints: recovery.pendingPoints,
    petTamed,
    pet,
    pets: listWorldPets(childId),
    nextCaveMission: pickScienceCaveMission(childId),
  };
}

// ---------------------------------------------------------------------------
// Full world state
// ---------------------------------------------------------------------------

export interface ScienceWorldStationState extends ScienceStationDef {
  status: "available" | "completed" | "locked";
  attempts: number;
  stars: number;
  completedAt: string | null;
  question: PublicGameQuestion | null;
}

export interface ScienceWorldState {
  worldId: string;
  student: { name: string };
  family: GameFamily | null;
  scienceSubjects: GoldenSubject[];
  stations: ScienceWorldStationState[];
  caveMission: ScienceCaveMission | null;
  progress: WorldProgress;
  pets: WorldPet[];
  xpTotal: number;
  xpToday: number;
}

export function getScienceWorldState(childId: string): ScienceWorldState {
  const child = getChildById(childId);
  const progress = getWorldProgress(childId);
  const bound = stationQuestions(childId);
  const progressByStation = new Map(progress.stations.map((s) => [s.stationId, s]));
  const stations: ScienceWorldStationState[] = SCIENCE_STATIONS.map((def) => {
    const p = progressByStation.get(def.id);
    const question = bound.get(def.id) ?? null;
    return {
      ...def,
      status: p?.completedAt ? "completed" : question ? "available" : "locked",
      attempts: p?.attempts || 0,
      stars: p?.stars || 0,
      completedAt: p?.completedAt || null,
      question,
    };
  });
  const summary = getGamificationSummary(childId);
  return {
    worldId: WORLD_ID,
    student: { name: firstNameOf(child?.name) },
    family: gameFamilyForChild(childId),
    scienceSubjects: scienceSubjectsForChild(childId),
    stations,
    caveMission: pickScienceCaveMission(childId),
    progress,
    pets: listWorldPets(childId),
    xpTotal: summary.xpTotal,
    xpToday: summary.xpToday,
  };
}
