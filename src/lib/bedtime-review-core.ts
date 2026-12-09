/**
 * «راجع قبل ما تنام» — pure selection logic (no DB, unit-tested).
 *
 * A light end-of-day set of at most five questions built only from the
 * child's own material: today's mistakes first, then older open mistakes
 * from the notebook, today's words, and finally weak words as filler.
 * The mix aims for up to 3 notebook questions + 2 word questions, then
 * fills from whichever side still has material, so a child with only
 * words (or only mistakes) still gets a full set when possible.
 */

export const BEDTIME_TOTAL = 5;
export const BEDTIME_MAX_QUESTIONS = 3;
export const BEDTIME_MAX_WORDS = 2;

export interface BedtimeQuestionCandidate {
  question_id: string;
  /** True when the last wrong answer was today (Riyadh day). */
  wrong_today: boolean;
  wrong_count: number;
}

export interface BedtimeWordCandidate {
  word_id: string;
  word: string;
  meaning_ar: string;
  emoji: string;
  /** "today" = words of the day, "weak" = weak-words filler. */
  source: "today" | "weak";
}

export type BedtimePick =
  | { kind: "question"; question_id: string; wrong_today: boolean }
  | { kind: "word"; word: BedtimeWordCandidate };

/** Small deterministic PRNG so the same child+day always sees the same order. */
export function seededRand(seedText: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function seededShuffle<T>(list: readonly T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Pick the bedtime set. Inputs are expected pre-sorted by priority
 * (today's mistakes first inside `questions`, today's words first inside
 * `words`); duplicates across/within lists are dropped. The result is
 * interleaved question/word so it feels light, then deterministically
 * shuffled within that pattern by `seed`.
 */
export function pickBedtimeItems(
  questions: readonly BedtimeQuestionCandidate[],
  words: readonly BedtimeWordCandidate[],
  seed: string,
  total: number = BEDTIME_TOTAL
): BedtimePick[] {
  const seenQ = new Set<string>();
  const qs = questions.filter((q) => {
    if (!q.question_id || seenQ.has(q.question_id)) return false;
    seenQ.add(q.question_id);
    return true;
  });
  const seenW = new Set<string>();
  const seenWordText = new Set<string>();
  const ws = words.filter((w) => {
    const text = w.word.trim().toLowerCase();
    if (!w.word_id || !text || !w.meaning_ar.trim()) return false;
    if (seenW.has(w.word_id) || seenWordText.has(text)) return false;
    seenW.add(w.word_id);
    seenWordText.add(text);
    return true;
  });

  let takeQ = Math.min(BEDTIME_MAX_QUESTIONS, qs.length);
  let takeW = Math.min(BEDTIME_MAX_WORDS, ws.length);
  // Fill up to `total` from whichever side still has material.
  while (takeQ + takeW < total && (takeQ < qs.length || takeW < ws.length)) {
    if (takeQ < qs.length && (takeW >= ws.length || takeQ <= takeW + 1)) takeQ += 1;
    else if (takeW < ws.length) takeW += 1;
    else takeQ += 1;
  }
  // Never exceed total even if the caps already do (total < caps).
  while (takeQ + takeW > total) {
    if (takeW > 0 && takeQ <= takeW) takeW -= 1;
    else takeQ -= 1;
  }

  const pickedQ: BedtimePick[] = qs
    .slice(0, takeQ)
    .map((q) => ({ kind: "question", question_id: q.question_id, wrong_today: q.wrong_today }));
  const pickedW: BedtimePick[] = ws.slice(0, takeW).map((w) => ({ kind: "word", word: w }));

  // Interleave: word, question, word, question… starting with the lighter
  // word question when there is one, leftovers appended in order.
  const rand = seededRand(seed);
  const qQueue = seededShuffle(pickedQ, rand);
  const wQueue = seededShuffle(pickedW, rand);
  const out: BedtimePick[] = [];
  while (qQueue.length || wQueue.length) {
    if (wQueue.length) out.push(wQueue.shift()!);
    if (qQueue.length) out.push(qQueue.shift()!);
    if (qQueue.length && !wQueue.length) out.push(qQueue.shift()!);
  }
  return out.slice(0, total);
}

/**
 * Build the MCQ for one word item: «ما معنى كلمة X؟» with meanings drawn
 * from the child's other words. Returns null when fewer than two distinct
 * distractor meanings exist (caller then drops the item rather than
 * inventing options).
 */
export function buildWordMeaningOptions(
  word: BedtimeWordCandidate,
  pool: readonly BedtimeWordCandidate[],
  seed: string,
  optionCount = 4
): string[] | null {
  const correct = word.meaning_ar.trim();
  const seen = new Set([correct]);
  const distractors: string[] = [];
  for (const p of pool) {
    const m = p.meaning_ar.trim();
    if (!m || seen.has(m) || p.word_id === word.word_id) continue;
    seen.add(m);
    distractors.push(m);
  }
  if (distractors.length < 2) return null;
  const rand = seededRand(seed);
  const chosen = seededShuffle(distractors, rand).slice(0, optionCount - 1);
  return seededShuffle([correct, ...chosen], rand);
}

export interface BedtimeSummary {
  total: number;
  answered: number;
  correct: number;
  done: boolean;
  /** Short Egyptian-dialect closing line for the child. */
  message: string;
}

export function bedtimeSummary(total: number, answered: number, correct: number): BedtimeSummary {
  const done = total > 0 && answered >= total;
  let message = "";
  if (total === 0) message = "يومك نضيف النهارده، مفيش حاجة تراجعها قبل النوم 🌙";
  else if (!done) message = "كمّل الخمسة الخفاف دول وبعدين نام على طول 🌙";
  else if (correct === total) message = "برافو! خلّصت مراجعة قبل النوم كلها صح 🎉 تصبح على خير 🌙";
  else if (correct >= Math.ceil(total / 2)) message = "تمام كده! راجعت قبل ما تنام، وده بيخلي المعلومة تثبت 💪 تصبح على خير 🌙";
  else message = "ولا يهمك، المهم إنك راجعت. بكره هنكمّل مع بعض 🌙 تصبح على خير";
  return { total, answered, correct, done, message };
}
