import { dayKey } from "@/lib/dates";
import { getDb, getFoldersWithStats } from "@/lib/db";
import { recordCompetitionActivity } from "@/lib/competition-activity";
import { awardActivityXp } from "@/lib/gamification";
import { selectWorldSubjects } from "@/lib/school-world";
import type { QuizQuestion } from "@/lib/types";

export const GAME3D_XP_PER_CORRECT = 5;
/** All of the student's subjects get a classroom; no cap. */
export const GAME3D_MAX_SUBJECTS = Number.POSITIVE_INFINITY;

export interface GameSubject {
  id: string;
  name: string;
  color: string;
  icon: string;
  subjectType: string;
}

export interface GoldenSubject {
  id: string;
  name: string;
  color: string;
  icon: string;
  subjectType: string;
  gradeLevel: string;
}

export interface PublicGameQuestion {
  questionId: string;
  prompt: string;
  options: string[];
}

export type GameQuestionInput = Pick<
  QuizQuestion,
  "id" | "question_type" | "prompt" | "options" | "correct_answer"
> & {
  explanation_ar?: string;
};

/** Trim leading/trailing whitespace and collapse internal whitespace runs to a single space. */
export function normalizeAnswer(s: string): string {
  return String(s ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

/** Normalized string equality; empty answers never match. */
export function isAnswerCorrect(choice: string, correct: string): boolean {
  const c = normalizeAnswer(choice);
  const k = normalizeAnswer(correct);
  return c !== "" && c === k;
}

/** Return a Fisher-Yates shuffled copy of options without mutating the input array. */
export function shuffleOptions(
  options: readonly string[],
  rng: () => number = Math.random
): string[] {
  const copy = [...options];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Strip answer/explanation fields and return only the public question payload.
 * Never includes correct_answer or explanation_ar.
 */
export function toPublicQuestion(q: GameQuestionInput): PublicGameQuestion {
  return {
    questionId: q.id,
    prompt: normalizeAnswer(q.prompt),
    options: [...q.options],
  };
}

function dedupeOptions(raw: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = normalizeAnswer(item);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function resolveTrueFalseOptions(
  storedOptions: readonly string[],
  correctAnswer: string
): string[] | null {
  const correct = normalizeAnswer(correctAnswer);
  if (!correct) return null;

  const cleaned = dedupeOptions(storedOptions);
  if (cleaned.length >= 2 && cleaned.some((opt) => isAnswerCorrect(opt, correct))) {
    return cleaned;
  }

  // Fallback pairs matching the exact stored true_false label so grading stays exact.
  const pairTable: Array<[string, string]> = [
    ["صح", "خطأ"],
    ["صحيح", "خطأ"],
    ["صواب", "خطأ"],
    ["صح", "خطا"],
    ["صحيح", "خطا"],
    ["صواب", "خطا"],
    ["True", "False"],
    ["true", "false"],
    ["TRUE", "FALSE"],
  ];

  for (const pair of pairTable) {
    if (pair.some((label) => isAnswerCorrect(label, correct))) {
      return [...pair];
    }
  }

  return null;
}

function normalizePlayableQuestion<T extends GameQuestionInput>(q: T): T | null {
  if (q.question_type !== "mcq" && q.question_type !== "true_false") {
    return null;
  }
  const prompt = normalizeAnswer(q.prompt);
  const correct = normalizeAnswer(q.correct_answer);
  if (!prompt || !correct) {
    return null;
  }

  let usableOptions: string[] | null = null;
  if (q.question_type === "true_false") {
    usableOptions = resolveTrueFalseOptions(q.options ?? [], correct);
  } else {
    const cleaned = dedupeOptions(q.options ?? []);
    if (cleaned.length >= 2 && cleaned.some((opt) => isAnswerCorrect(opt, correct))) {
      usableOptions = cleaned;
    }
  }

  if (!usableOptions || usableOptions.length < 2) {
    return null;
  }

  return {
    ...q,
    prompt,
    options: usableOptions,
  };
}

/**
 * Filter questions to valid mcq/true_false items with >=2 usable options and
 * correct_answer present among the options, then pick one at random.
 */
export function pickGameQuestion<T extends GameQuestionInput>(
  questions: readonly T[],
  rng: () => number = Math.random
): T | null {
  const usable: T[] = [];
  for (const q of questions) {
    const normalized = normalizePlayableQuestion(q);
    if (normalized) usable.push(normalized);
  }
  if (usable.length === 0) return null;
  const rawIdx = Math.floor(rng() * usable.length);
  const idx = Math.max(0, Math.min(usable.length - 1, rawIdx));
  return usable[idx];
}

/** Return ALL visible subject folders for the child using the world subject selector (no cap). */
export function gameSubjectsForChild(childId: string): GameSubject[] {
  const folders = getFoldersWithStats(childId);
  const { subjects } = selectWorldSubjects(folders);
  return subjects.map((s) => ({
    id: s.id,
    name: s.name,
    color: s.color || "",
    icon: s.icon || "",
    subjectType: s.subject_type || "other",
  }));
}

/**
 * Return ALL visible subject folders for the golden 3D school wing (no cap),
 * including color, icon, subjectType, and gradeLevel for themed classrooms.
 * Never includes questions or correct answers.
 */
export function goldenSubjectsForChild(childId: string): GoldenSubject[] {
  const folders = getFoldersWithStats(childId);
  const { subjects } = selectWorldSubjects(folders);
  return subjects.map((s) => ({
    id: s.id,
    name: s.name,
    color: s.color || "",
    icon: s.icon || "",
    subjectType: s.subject_type || "other",
    gradeLevel: s.grade_level || "",
  }));
}

/**
 * Award 5 XP for a correct 3D game answer, at most once per question per Riyadh day.
 * No daily XP cap. Wrong answers always grant 0 XP.
 */
export function awardGame3dXp(
  childId: string,
  questionId: string,
  correct: boolean
): number {
  const ref = String(questionId ?? "").trim().slice(0, 80);
  if (!ref) return 0;
  // Every answered 3D-game question counts in the family competition.
  recordCompetitionActivity(childId, "game3d", 1, correct ? 1 : 0, ref);
  if (!correct) return 0;
  const today = dayKey();
  const existing = getDb()
    .prepare(
      "SELECT id FROM xp_events WHERE child_id = ? AND kind = 'game3d' AND ref = ? AND day = ? LIMIT 1"
    )
    .get(childId, ref, today) as { id: number } | undefined;
  if (existing) return 0;
  return awardActivityXp(childId, "game3d", GAME3D_XP_PER_CORRECT, ref);
}
