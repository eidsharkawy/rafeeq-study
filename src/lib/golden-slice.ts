import { getDb } from "@/lib/db";
import { getMistakeNotebook } from "@/lib/eight-ideas";
import {
  awardGame3dXp,
  isAnswerCorrect,
  pickGameQuestion,
  shuffleOptions,
  toPublicQuestion,
  type PublicGameQuestion,
} from "@/lib/game3d";
import { getGamificationSummary } from "@/lib/gamification";
import { childCanSeeItem, recordItemReview } from "@/lib/learning";

/**
 * «الشريحة الذهبية» — one mission from the student's own mistake notebook.
 * Fixing the mistake plants a named tree that persists per student.
 * Grading, points and XP are server-only: the public mission payload never
 * carries the correct answer or the explanation.
 */

export interface GoldenTree {
  questionId: string;
  plantedAt: string;
}

export interface GoldenMission {
  question: PublicGameQuestion;
  subjectName: string;
  pendingPoints: number;
}

let schemaReadyDb: ReturnType<typeof getDb> | null = null;

export function ensureGoldenSliceSchema() {
  const currentDb = getDb();
  if (schemaReadyDb === currentDb) return;
  currentDb.exec(`
    CREATE TABLE IF NOT EXISTS game3d_golden_trees (
      child_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      planted_at TEXT NOT NULL,
      PRIMARY KEY (child_id, question_id)
    );
    CREATE INDEX IF NOT EXISTS idx_golden_trees_child ON game3d_golden_trees(child_id, planted_at);
  `);
  schemaReadyDb = currentDb;
}

export function listGoldenTrees(childId: string): GoldenTree[] {
  ensureGoldenSliceSchema();
  const rows = getDb()
    .prepare(
      "SELECT question_id, planted_at FROM game3d_golden_trees WHERE child_id = ? ORDER BY planted_at ASC, question_id ASC"
    )
    .all(childId) as Array<{ question_id: string; planted_at: string }>;
  return rows.map((r) => ({ questionId: r.question_id, plantedAt: r.planted_at }));
}

/** Plant once per (student, question); repeats return the existing tree. */
export function plantGoldenTree(
  childId: string,
  questionId: string
): { tree: GoldenTree; created: boolean } {
  ensureGoldenSliceSchema();
  const plantedAt = new Date().toISOString();
  const result = getDb()
    .prepare(
      "INSERT OR IGNORE INTO game3d_golden_trees (child_id, question_id, planted_at) VALUES (?, ?, ?)"
    )
    .run(childId, questionId, plantedAt);
  const row = getDb()
    .prepare(
      "SELECT question_id, planted_at FROM game3d_golden_trees WHERE child_id = ? AND question_id = ?"
    )
    .get(childId, questionId) as { question_id: string; planted_at: string };
  return {
    tree: { questionId: row.question_id, plantedAt: row.planted_at },
    created: Number(result.changes) > 0,
  };
}

/**
 * The next open, playable mistake from the student's notebook that has no
 * tree yet. Returns only the public question (no answer, no explanation).
 */
export function pickGoldenMission(childId: string): GoldenMission | null {
  const notebook = getMistakeNotebook(childId);
  const planted = new Set(listGoldenTrees(childId).map((t) => t.questionId));
  for (const item of notebook.open) {
    if (planted.has(item.question_id)) continue;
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

export type GoldenAnswerResult =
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
      tree: GoldenTree | null;
      treeCreated: boolean;
      trees: GoldenTree[];
      nextMission: GoldenMission | null;
    };

/**
 * Grade one golden-slice answer on the server. The question must be an open
 * entry in the student's own mistake notebook; a correct answer recovers its
 * pending notebook points, earns the usual game3d XP (once per question per
 * day) and plants the student's tree exactly once.
 */
export function submitGoldenAnswer(
  childId: string,
  questionId: string,
  choice: string
): GoldenAnswerResult {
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
  const row = getDb()
    .prepare("SELECT id, correct_answer, explanation_ar FROM questions WHERE id = ?")
    .get(qid) as { id: string; correct_answer: string; explanation_ar: string } | undefined;
  if (!row) {
    return { ok: false, status: 404, error: "السؤال غير موجود" };
  }

  const correct = isAnswerCorrect(choice, row.correct_answer);
  const recovery = recordItemReview(childId, "question", row.id, correct, "mistakes");
  const xpEarned = awardGame3dXp(childId, row.id, correct);
  let tree: GoldenTree | null = null;
  let treeCreated = false;
  if (correct) {
    const planted = plantGoldenTree(childId, row.id);
    tree = planted.tree;
    treeCreated = planted.created;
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
    tree,
    treeCreated,
    trees: listGoldenTrees(childId),
    nextMission: pickGoldenMission(childId),
  };
}
