/**
 * Server-side grading for lesson questions (Wonder audit A3, phase 3).
 *
 * Policy: a student's client NEVER receives a question's correct_answer or
 * explanation before answering, and NEVER tells the server whether an
 * answer was right. The server grades the submitted answer text against
 * the stored question — the same pattern the Godot game already used
 * (game3d answer route). After grading, the correct answer + explanation
 * are returned so the UI can show feedback.
 *
 * Synthetic quiz questions (quiz-builder) are derived on the client from
 * words/cards the student already studies; their ids encode the source
 * item and variant, so the server can re-derive the correct answer from
 * the source row deterministically:
 *   synth-w-ena-<wordId>-<v>  → word.meaning_ar
 *   synth-w-aen-<wordId>-<v>  → word.word
 *   synth-w-fb-<wordId>-<v>   → word.word
 *   synth-w-tf-<wordId>-<v>   → v % 2 === 0 ? "صح" : "خطأ"   (quiz-builder fmt 2)
 *   synth-c-mcq-<cardId>-<i>  → card.back
 *   synth-c-tf-<cardId>-<i>   → i % 2 === 0 ? "صح" : "خطأ"   (quiz-builder card tf)
 */
import { getDb } from "./db";
import { childCanSeeItem } from "./learning";
import { isRightAnswer } from "./learn-shared";
import type { QuizQuestion } from "./types";

export interface GradedAnswer {
  correct: boolean;
  correctAnswer: string;
  explanationAr: string;
  /** True when the id is a real row in the questions table. */
  isRealQuestion: boolean;
}

/** Strip the answer + explanation from a question for student-facing payloads. */
export function toPublicLearnQuestion(q: QuizQuestion): QuizQuestion {
  return { ...q, correct_answer: "", explanation_ar: "" };
}

interface SynthParts {
  kind: "word" | "card";
  format: string;
  sourceId: string;
  variant: number;
}

export function parseSyntheticQuestionId(id: string): SynthParts | null {
  const m = /^synth-(w|c)-([a-z]+)-(.+)-(\d+)$/.exec(id);
  if (!m) return null;
  const [, wc, format, sourceId, variant] = m;
  const kind = wc === "w" ? "word" : "card";
  const valid =
    kind === "word"
      ? ["ena", "aen", "fb", "tf"].includes(format)
      : ["mcq", "tf"].includes(format);
  if (!valid) return null;
  return { kind, format, sourceId, variant: Number(variant) };
}

function syntheticCorrectAnswer(
  childId: string,
  parts: SynthParts
): { correctAnswer: string; explanationAr: string } | null {
  const db = getDb();
  if (parts.kind === "word") {
    if (!childCanSeeItem(childId, "word", parts.sourceId)) return null;
    const w = db
      .prepare("SELECT word, meaning_ar FROM vocab_words WHERE id = ?")
      .get(parts.sourceId) as { word: string; meaning_ar: string } | undefined;
    if (!w) return null;
    if (parts.format === "ena") return { correctAnswer: w.meaning_ar, explanationAr: "" };
    if (parts.format === "aen" || parts.format === "fb")
      return { correctAnswer: w.word, explanationAr: "" };
    // tf
    return { correctAnswer: parts.variant % 2 === 0 ? "صح" : "خطأ", explanationAr: "" };
  }
  if (!childCanSeeItem(childId, "card", parts.sourceId)) return null;
  const c = db
    .prepare("SELECT front, back FROM study_cards WHERE id = ?")
    .get(parts.sourceId) as { front: string; back: string } | undefined;
  if (!c) return null;
  if (parts.format === "mcq") return { correctAnswer: c.back, explanationAr: c.back };
  return { correctAnswer: parts.variant % 2 === 0 ? "صح" : "خطأ", explanationAr: c.back };
}

/**
 * Grade one submitted answer for one question, server-side only.
 * Returns null when the question does not exist or is not visible to the child.
 */
export function gradeQuestionForChild(
  childId: string,
  questionId: string,
  answer: string
): GradedAnswer | null {
  const synth = parseSyntheticQuestionId(questionId);
  if (synth) {
    const resolved = syntheticCorrectAnswer(childId, synth);
    if (!resolved) return null;
    return {
      correct: isRightAnswer(answer, resolved.correctAnswer),
      correctAnswer: resolved.correctAnswer,
      explanationAr: resolved.explanationAr,
      isRealQuestion: false,
    };
  }
  if (!childCanSeeItem(childId, "question", questionId)) return null;
  const row = getDb()
    .prepare("SELECT correct_answer, explanation_ar FROM questions WHERE id = ?")
    .get(questionId) as { correct_answer: string; explanation_ar: string } | undefined;
  if (!row) return null;
  return {
    correct: isRightAnswer(answer, row.correct_answer),
    correctAnswer: row.correct_answer,
    explanationAr: row.explanation_ar || "",
    isRealQuestion: true,
  };
}

export interface AnswerSetResult {
  score: number;
  total: number;
  perQuestion: Array<{ id: string; correct: boolean }>;
}

/**
 * Grade a whole submitted answer set. Duplicate ids count once (first
 * answer wins). Unresolvable/invisible ids are dropped, never counted.
 */
export function gradeAnswerSet(
  childId: string,
  answers: Array<{ id?: unknown; answer?: unknown }>
): AnswerSetResult {
  const seen = new Set<string>();
  const perQuestion: Array<{ id: string; correct: boolean }> = [];
  let score = 0;
  for (const entry of answers.slice(0, 500)) {
    const id = typeof entry?.id === "string" ? entry.id : "";
    const answer = typeof entry?.answer === "string" ? entry.answer : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const graded = gradeQuestionForChild(childId, id, answer);
    if (!graded) continue;
    perQuestion.push({ id, correct: graded.correct });
    if (graded.correct) score += 1;
  }
  return { score, total: perQuestion.length, perQuestion };
}
