import crypto from "node:crypto";
import { getChildById, getDb } from "./db";
import { childCanSeeItem, ensureLearningSchema } from "./learning";
import { normalizeAnswer } from "./learn-shared";
import {
  buildExplainPrompt,
  fallbackExplanation,
  levelBandForGrade,
  oneSentence,
  sanitizeGeneratedExplanation,
  timesExplanation,
  wordExplanation,
  type LevelBand,
} from "./explain-mistake-core";

/**
 * Explain the mistake (شرح الغلطة) — server service.
 *
 * Order: (1) the stored explanation, normalized to one sentence;
 * (2) the additive cache; (3) Gemini generation (strict one-sentence
 * prompt, no child names/personal data) cached for next time;
 * (4) a deterministic fallback that only restates the correct answer.
 * AI failure/timeout never blocks practice and the fallback is not cached,
 * so a later attempt can still get a real explanation.
 *
 * No pre-answer leakage: the caller must present a chosen answer and the
 * server verifies it against the stored correct answer — a correct (or
 * empty) choice gets nothing. Questions sitting inside an unsubmitted
 * mock exam, parent quiz or family challenge for this child are refused
 * until submission, so the endpoint can't be used to peek mid-assessment.
 */

export const EXPLAIN_MISTAKE_DDL = `
  CREATE TABLE IF NOT EXISTS mistake_explanations (
    cache_key TEXT PRIMARY KEY,
    question_ref TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    wrong_choice TEXT NOT NULL,
    level_band TEXT NOT NULL,
    explanation TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'gemini',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_mistake_explanations_ref ON mistake_explanations(question_ref);
`;

let schemaReady = false;
export function ensureExplainMistakeSchema() {
  if (schemaReady) return;
  getDb().exec(EXPLAIN_MISTAKE_DDL);
  schemaReady = true;
}
function db() {
  ensureExplainMistakeSchema();
  return getDb();
}

export type ExplainKind = "question" | "word" | "times" | "parent_quiz_question";

export interface ExplainInput {
  kind: ExplainKind;
  id?: string;
  chosen: string;
  /** word only: which side was asked. Default en_to_ar (meaning is correct). */
  direction?: "en_to_ar" | "ar_to_en";
  /** times only. */
  a?: number;
  b?: number;
}

export type ExplainSource = "stored" | "cache" | "gemini" | "fallback";

export type ExplainResult =
  | { ok: true; explanation: string; source: ExplainSource }
  | { ok: false; code: "not_found" | "forbidden" | "not_wrong" | "active_assessment" | "invalid" };

export interface ExplainDeps {
  /** Returns generated text, or null/throws when AI is unavailable. Mocked in tests. */
  generate?: (prompt: string) => Promise<string | null>;
}

async function defaultGenerate(prompt: string): Promise<string | null> {
  const { generateContentWithRetry, getConfiguredApiKeys, getExtractModel } = await import("./gemini");
  if (getConfiguredApiKeys().length === 0) return null;
  const { text } = await generateContentWithRetry(
    getExtractModel(),
    { contents: prompt, config: { temperature: 0.2, maxOutputTokens: 160 } },
    8000
  );
  return text ?? null;
}

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

function parseOptions(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.map((o) => String(o)) : [];
  } catch {
    return [];
  }
}

/** True while the question is inside an unsubmitted assessment for this child. */
function inActiveAssessment(childId: string, questionId: string): boolean {
  try {
    ensureLearningSchema();
    const exams = db()
      .prepare("SELECT question_ids_json FROM mock_exams WHERE child_id = ? AND status != 'done'")
      .all(childId) as Array<{ question_ids_json: string }>;
    for (const exam of exams) {
      try {
        const ids = JSON.parse(exam.question_ids_json) as Array<{ id?: string } | string>;
        if (ids.some((x) => (typeof x === "string" ? x : x?.id) === questionId)) return true;
      } catch {
        /* ignore corrupt row */
      }
    }
    const challenge = db()
      .prepare(
        `SELECT 1 AS hit FROM challenge_entries e
         JOIN family_challenges c ON c.id = e.challenge_id
         WHERE e.child_id = ? AND e.completed_at IS NULL AND c.payload_json LIKE ?
         LIMIT 1`
      )
      .get(childId, `%${questionId}%`) as { hit: number } | undefined;
    if (challenge) return true;
  } catch {
    /* tables not created yet — nothing active */
  }
  try {
    const quiz = db()
      .prepare(
        `SELECT 1 AS hit FROM parent_quiz_assignments a
         JOIN parent_quiz_questions q ON q.quiz_id = a.quiz_id
         WHERE a.child_id = ? AND a.status != 'done' AND q.bank_question_id = ?
         LIMIT 1`
      )
      .get(childId, questionId) as { hit: number } | undefined;
    if (quiz) return true;
  } catch {
    /* parent-quiz tables not created yet */
  }
  return false;
}

interface ResolvedQuestion {
  ref: string;
  prompt: string;
  options: string[];
  correctAnswer: string;
  storedExplanation: string;
}

async function explainResolved(
  resolved: ResolvedQuestion,
  chosen: string,
  levelBand: LevelBand,
  deps: ExplainDeps
): Promise<ExplainResult> {
  if (!chosen.trim()) return { ok: false, code: "invalid" };
  if (normalizeAnswer(chosen) === normalizeAnswer(resolved.correctAnswer)) {
    return { ok: false, code: "not_wrong" };
  }

  const stored = oneSentence(resolved.storedExplanation);
  if (stored) return { ok: true, explanation: stored, source: "stored" };

  const contentHash = sha(
    [resolved.prompt, resolved.correctAnswer, resolved.options.join("\u0001")].join("\u0002")
  );
  const wrongChoice = normalizeAnswer(chosen).slice(0, 200);
  const cacheKey = sha([resolved.ref, contentHash, wrongChoice, levelBand].join("\u0002"));

  const cached = db()
    .prepare("SELECT explanation FROM mistake_explanations WHERE cache_key = ?")
    .get(cacheKey) as { explanation: string } | undefined;
  if (cached?.explanation) {
    return { ok: true, explanation: oneSentence(cached.explanation), source: "cache" };
  }

  let generated = "";
  try {
    const generate = deps.generate ?? defaultGenerate;
    const raw = await generate(
      buildExplainPrompt({
        prompt: resolved.prompt,
        options: resolved.options,
        chosen: chosen.trim(),
        correctAnswer: resolved.correctAnswer,
        levelBand,
      })
    );
    generated = sanitizeGeneratedExplanation(raw);
  } catch {
    generated = "";
  }

  if (!generated) {
    return { ok: true, explanation: fallbackExplanation(resolved.correctAnswer), source: "fallback" };
  }

  db()
    .prepare(
      `INSERT OR IGNORE INTO mistake_explanations
         (cache_key, question_ref, content_hash, wrong_choice, level_band, explanation, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'gemini', ?)`
    )
    .run(cacheKey, resolved.ref, contentHash, wrongChoice, levelBand, generated, new Date().toISOString());
  return { ok: true, explanation: generated, source: "gemini" };
}

export async function explainMistake(
  childId: string,
  input: ExplainInput,
  deps: ExplainDeps = {}
): Promise<ExplainResult> {
  const child = getChildById(childId);
  if (!child) return { ok: false, code: "forbidden" };
  const levelBand = levelBandForGrade(child.grade_level);
  const chosen = String(input.chosen ?? "");

  if (input.kind === "times") {
    const a = Number(input.a);
    const b = Number(input.b);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || a > 20 || b < 1 || b > 20) {
      return { ok: false, code: "invalid" };
    }
    if (!chosen.trim()) return { ok: false, code: "invalid" };
    if (normalizeAnswer(chosen) === normalizeAnswer(String(a * b))) {
      return { ok: false, code: "not_wrong" };
    }
    return { ok: true, explanation: timesExplanation(a, b), source: "stored" };
  }

  const id = String(input.id || "").trim();
  if (!id) return { ok: false, code: "invalid" };

  if (input.kind === "word") {
    if (!childCanSeeItem(childId, "word", id)) return { ok: false, code: "forbidden" };
    const row = db()
      .prepare("SELECT word, meaning_ar FROM vocab_words WHERE id = ?")
      .get(id) as { word: string; meaning_ar: string } | undefined;
    if (!row) return { ok: false, code: "not_found" };
    const correctAnswer = input.direction === "ar_to_en" ? row.word : row.meaning_ar;
    if (!chosen.trim()) return { ok: false, code: "invalid" };
    if (normalizeAnswer(chosen) === normalizeAnswer(correctAnswer)) {
      return { ok: false, code: "not_wrong" };
    }
    return { ok: true, explanation: wordExplanation(row.word, row.meaning_ar), source: "stored" };
  }

  if (input.kind === "parent_quiz_question") {
    let row: { prompt: string; options_json: string; correct_answer: string; explanation_ar: string; quiz_id: string } | undefined;
    let assignedDone = false;
    try {
      row = db()
        .prepare("SELECT prompt, options_json, correct_answer, explanation_ar, quiz_id FROM parent_quiz_questions WHERE id = ?")
        .get(id) as typeof row;
      if (row) {
        const assignment = db()
          .prepare(
            "SELECT status FROM parent_quiz_assignments WHERE quiz_id = ? AND child_id = ? LIMIT 1"
          )
          .get(row.quiz_id, childId) as { status: string } | undefined;
        if (!assignment) return { ok: false, code: "forbidden" };
        assignedDone = assignment.status === "done";
      }
    } catch {
      return { ok: false, code: "not_found" };
    }
    if (!row) return { ok: false, code: "not_found" };
    if (!assignedDone) return { ok: false, code: "active_assessment" };
    return explainResolved(
      {
        ref: `parent_quiz_question:${id}`,
        prompt: row.prompt,
        options: parseOptions(row.options_json),
        correctAnswer: row.correct_answer,
        storedExplanation: row.explanation_ar,
      },
      chosen,
      levelBand,
      deps
    );
  }

  // kind === "question" (bank question)
  if (!childCanSeeItem(childId, "question", id)) return { ok: false, code: "forbidden" };
  const row = db()
    .prepare("SELECT prompt, options_json, correct_answer, explanation_ar FROM questions WHERE id = ?")
    .get(id) as
    | { prompt: string; options_json: string; correct_answer: string; explanation_ar: string }
    | undefined;
  if (!row) return { ok: false, code: "not_found" };
  if (inActiveAssessment(childId, id)) return { ok: false, code: "active_assessment" };
  return explainResolved(
    {
      ref: `question:${id}`,
      prompt: row.prompt,
      options: parseOptions(row.options_json),
      correctAnswer: row.correct_answer,
      storedExplanation: row.explanation_ar,
    },
    chosen,
    levelBand,
    deps
  );
}
