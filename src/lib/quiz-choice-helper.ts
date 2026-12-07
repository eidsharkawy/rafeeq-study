// Pure helpers to enforce choice-only quizzes/exams (no Node/DB/Next imports).

export const CHOICE_ONLY_SQL =
  "(question_type = 'true_false' OR (question_type = 'mcq' AND options_json != '' AND options_json != '[]'))";

const BOOLEAN_ANSWERS = new Set(["صح", "خطا", "خطأ", "صواب", "true", "false"]);

const EN_PREPOSITIONS = [
  "on",
  "in",
  "at",
  "to",
  "for",
  "with",
  "by",
  "from",
  "of",
  "under",
  "over",
];

const AR_FALLBACKS = [
  "غير ذلك",
  "جميع ما سبق",
  "لا شيء مما سبق",
  "المحيط الهادئ",
  "البحر الأحمر",
  "نهر النيل",
];

const EN_FALLBACKS = [
  "none of these",
  "always",
  "every day",
  "something else",
  "other",
  "usually",
];

function normalizeKey(text: string): string {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[.,،؛;!?؟"'()]/g, "")
    .replace(/\s+/g, " ");
}

function seededRand(seed: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  if (h === 0) h = 1;
  return () => {
    h ^= h << 13;
    h >>>= 0;
    h ^= h >>> 17;
    h >>>= 0;
    h ^= h << 5;
    h >>>= 0;
    return h / 0x100000000;
  };
}

function deterministicShuffle<T>(items: readonly T[], rand: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function isChoiceQuestionRow(questionType: string, options: readonly string[]): boolean {
  if (questionType === "true_false") return true;
  if (questionType === "mcq") {
    const valid = options.map((o) => String(o || "").trim()).filter(Boolean);
    return valid.length >= 2;
  }
  return false;
}

/**
 * True when a stored question is corrupt: it has at least two distinct
 * options, but the correct answer is not among them, so it can never be
 * answered. true/false questions are never corrupt — their options are
 * fixed to صح / خطأ. This is the single check behind ensureChoiceQuestion's
 * null, reused by grading so a skipped question is never counted either.
 */
export function isCorruptChoiceQuestion(q: {
  question_type: string;
  options: readonly string[];
  correct_answer: string;
}): boolean {
  if (q.question_type === "true_false") return false;
  const cleanCorrect = String(q.correct_answer || "").trim();
  const cleanOpts = q.options.map((o) => String(o || "").trim()).filter(Boolean);
  const seen = new Set<string>();
  for (const o of cleanOpts) {
    const k = normalizeKey(o);
    if (!k || seen.has(k)) continue;
    seen.add(k);
  }
  const ck = normalizeKey(cleanCorrect);
  return seen.size >= 2 && Boolean(cleanCorrect && ck) && !seen.has(ck);
}

export function ensureChoiceQuestion(
  q: {
    id: string;
    question_type: string;
    prompt: string;
    options: readonly string[];
    correct_answer: string;
  },
  distractorPool: readonly string[],
  seed: string
): { question_type: "mcq" | "true_false"; options: string[] } | null {
  const rand = seededRand(seed);

  if (q.question_type === "true_false") {
    return { question_type: "true_false", options: ["صح", "خطأ"] };
  }

  const cleanCorrect = String(q.correct_answer || "").trim();
  const cleanOpts = q.options.map((o) => String(o || "").trim()).filter(Boolean);

  // Deduplicate existing options
  const seen = new Set<string>();
  const uniqOpts: string[] = [];
  for (const o of cleanOpts) {
    const k = normalizeKey(o);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    uniqOpts.push(o);
  }

  if (uniqOpts.length >= 2) {
    if (isCorruptChoiceQuestion(q)) {
      // Stored content is corrupt: the correct answer is not among the
      // options. Never silently rewrite the options — warn and skip the
      // question so the child never sees an unanswerable one. This runs
      // during a live session (quiz, review, exam), so throwing here would
      // break the session.
      console.warn(
        `[quiz-choice-helper] skipping question ${q.id}: correct answer missing from options`,
      );
      return null;
    }
    return {
      question_type: "mcq",
      options: deterministicShuffle(uniqOpts, rand),
    };
  }

  // Synthesize 4 choice options for legacy fill_blank questions
  const correctKey = normalizeKey(cleanCorrect);
  const picked: string[] = [];
  const used = new Set<string>();
  if (cleanCorrect) {
    used.add(correctKey);
    picked.push(cleanCorrect);
  }

  const isArabic = /[\u0600-\u06FF]/.test(cleanCorrect);
  const isLatin = /[A-Za-z]/.test(cleanCorrect);
  const isPrep = isLatin && EN_PREPOSITIONS.includes(cleanCorrect.toLowerCase());

  const addCandidate = (raw: string) => {
    if (picked.length >= 4) return;
    const trimmed = String(raw || "").trim();
    if (!trimmed) return;
    const key = normalizeKey(trimmed);
    if (!key || used.has(key) || BOOLEAN_ANSWERS.has(key)) return;
    used.add(key);
    picked.push(trimmed);
  };

  if (isPrep) {
    for (const prep of deterministicShuffle(EN_PREPOSITIONS, rand)) {
      addCandidate(prep);
    }
  }

  // Prefer matching-language candidates from the subject/quiz distractor pool
  const poolClean = deterministicShuffle(distractorPool, rand);
  for (const cand of poolClean) {
    const trimmed = String(cand || "").trim();
    if (!trimmed || trimmed.length > 80) continue;
    if (isArabic && !/[\u0600-\u06FF]/.test(trimmed)) continue;
    if (isLatin && !isArabic && !/[A-Za-z]/.test(trimmed)) continue;
    addCandidate(trimmed);
  }

  // Fallback to any pool item if still under 4
  for (const cand of poolClean) {
    if (picked.length >= 4) break;
    const trimmed = String(cand || "").trim();
    if (trimmed && trimmed.length <= 80) addCandidate(trimmed);
  }

  // Final deterministic fallbacks so we always have 4 choices
  const fallbacks = isArabic ? AR_FALLBACKS : EN_FALLBACKS;
  for (const fb of deterministicShuffle(fallbacks, rand)) {
    addCandidate(fb);
  }

  return {
    question_type: "mcq",
    options: deterministicShuffle(picked, rand),
  };
}
