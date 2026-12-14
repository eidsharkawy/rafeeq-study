import type { QuizQuestion, StudyCard, VocabWord } from "./types";

/**
 * Interactive games for EVERY subject, not only English.
 * English folders already have vocab words; other subjects (Arabic, math,
 * science, social studies, religion…) have concept cards and quiz questions.
 * We turn those into word/meaning pairs in the same shape the games already
 * consume: the short answer is the "word", the question/term is its meaning.
 * Long answers are skipped so tiles stay readable for a child.
 */

const MAX_ANSWER_LEN = 60;
const MAX_PROMPT_LEN = 140;

function clean(text: string): string {
  return (text || "").replace(/\s+/g, " ").trim();
}

function pair(id: string, folderId: string, answer: string, prompt: string, emoji: string): VocabWord {
  return {
    id,
    folder_id: folderId,
    word: answer,
    meaning_ar: prompt,
    phonetic_ar: "",
    syllables: "",
    part_of_speech: "",
    example_en: "",
    example_ar: "",
    emoji,
    difficulty: 1,
    mastery_level: 0,
    correct_count: 0,
    wrong_count: 0,
    next_review_at: null,
    source_page: null,
    created_at: "",
  };
}

export function subjectGamePairs(
  folderId: string,
  cards: StudyCard[],
  questions: QuizQuestion[]
): VocabWord[] {
  const seen = new Set<string>();
  const out: VocabWord[] = [];
  const add = (id: string, answerRaw: string, promptRaw: string, emoji: string) => {
    const answer = clean(answerRaw);
    const prompt = clean(promptRaw);
    if (!answer || !prompt) return;
    if (answer.length > MAX_ANSWER_LEN || prompt.length > MAX_PROMPT_LEN) return;
    if (answer === prompt) return;
    const key = answer.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(pair(id, folderId, answer, prompt, emoji));
  };

  for (const c of cards) add(`card:${c.id}`, c.back, c.front, "🃏");
  for (const q of questions) {
    if (Array.isArray(q.options) && q.options.length >= 2) {
      add(`q:${q.id}`, q.correct_answer, q.prompt, "🎯");
    }
  }
  return out;
}

/**
 * Faces for the pronunciation/flash card: the question always comes first and
 * tapping flips to the answer. Real vocab shows the word first and its meaning
 * on the back; subject pairs store the answer in `word` and the question in
 * `meaning_ar` (so tile games can use the short answer), so their faces swap.
 */
export function flashcardFaces(word: VocabWord): { subject: boolean; front: string; back: string } {
  const subject = /^(card|q):/.test(word.id);
  return subject
    ? { subject, front: word.meaning_ar, back: word.word }
    : { subject, front: word.word, back: word.meaning_ar };
}

/** Words for the interactive games: real vocab when present, subject pairs otherwise. */
export function gameWordsFor(
  folderId: string,
  words: VocabWord[],
  cards: StudyCard[],
  questions: QuizQuestion[]
): VocabWord[] {
  if (words.length >= 2) return words;
  const pairs = subjectGamePairs(folderId, cards, questions);
  return pairs.length >= 2 ? pairs : words;
}

/**
 * Balloon word-catch and listen-and-pick only suit English vocabulary for
 * older children. KG keeps its own listen/balloon activities untouched.
 */
export const ENGLISH_ONLY_GAME_MODES = ["word-catch", "listen-pick"] as const;

export function gameModeAllowedForSubject(
  mode: string,
  subjectType: string | null | undefined,
  isVirtualEnglishWords = false
): boolean {
  if (!(ENGLISH_ONLY_GAME_MODES as readonly string[]).includes(mode)) return true;
  return isVirtualEnglishWords || subjectType === "english";
}
