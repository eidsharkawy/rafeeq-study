import { dayKey } from "./dates";
import { getDb, getWeakWords, recordWordProgress } from "./db";
import { awardActivityXp } from "./gamification";
import { isRightAnswer } from "./learn-shared";
import {
  STORY_MAX_WORDS,
  STORY_MIN_WORDS,
  buildFallbackStory,
  buildStoryPrompt,
  buildStoryQuestions,
  parseAiStory,
  type StoryQuestion,
  type StoryWord,
} from "./word-stories-core";

/**
 * قصص قصيرة بالكلمات الصعبة — server side. One story per child per day,
 * built from the child's weakest words. Gemini is used only when keys
 * are configured and its output passes parseAiStory validation; any
 * failure falls back to the deterministic local story (see core for the
 * no-invented-facts rules). A card peek never triggers generation.
 * Questions are local/deterministic; answering records word progress and
 * completion XP is granted once.
 */

export const WORD_STORIES_DDL = `
  CREATE TABLE IF NOT EXISTS word_stories (
    child_id TEXT NOT NULL,
    day TEXT NOT NULL,
    title TEXT NOT NULL,
    paragraphs_json TEXT NOT NULL,
    words_json TEXT NOT NULL,
    questions_json TEXT NOT NULL,
    answers_json TEXT NOT NULL DEFAULT '{}',
    source TEXT NOT NULL DEFAULT 'fallback',
    completed_at TEXT,
    xp INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, day)
  );
`;

let schemaReady = false;
export function ensureWordStoriesSchema() {
  if (schemaReady) return;
  getDb().exec(WORD_STORIES_DDL);
  schemaReady = true;
}
function db() {
  ensureWordStoriesSchema();
  return getDb();
}
const nowIso = () => new Date().toISOString();

interface StoryRow {
  title: string;
  paragraphs_json: string;
  words_json: string;
  questions_json: string;
  answers_json: string;
  source: string;
  completed_at: string | null;
  xp: number;
}

type Answers = Record<string, { answer: string; correct: boolean }>;

/** The child's weakest usable words: really weak first, deduped by text. */
function storyWords(childId: string): StoryWord[] {
  const weak = getWeakWords(40, childId);
  const ranked = [...weak].sort((a, b) => {
    const score = (w: (typeof weak)[number]) =>
      (w.wrong_count > w.correct_count ? 100 : 0) + (w.wrong_count - w.correct_count) * 10 - w.mastery_level;
    return score(b) - score(a);
  });
  const seen = new Set<string>();
  const out: StoryWord[] = [];
  for (const w of ranked) {
    const key = w.word.trim().toLowerCase();
    if (!key || !w.meaning_ar.trim() || seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: w.id,
      word: w.word.trim(),
      meaning_ar: w.meaning_ar.trim(),
      emoji: w.emoji || "📝",
      example_en: w.example_en || "",
      example_ar: w.example_ar || "",
    });
    if (out.length >= STORY_MAX_WORDS) break;
  }
  return out;
}

function loadRow(childId: string, day: string): StoryRow | undefined {
  return db()
    .prepare(
      "SELECT title, paragraphs_json, words_json, questions_json, answers_json, source, completed_at, xp FROM word_stories WHERE child_id = ? AND day = ?"
    )
    .get(childId, day) as StoryRow | undefined;
}

function publicPayload(day: string, row: StoryRow | undefined, available: number) {
  const questions = row ? (JSON.parse(row.questions_json) as StoryQuestion[]) : [];
  const answers = row ? (JSON.parse(row.answers_json) as Answers) : {};
  const answered = questions.filter((q) => answers[q.id]).length;
  const correct = questions.filter((q) => answers[q.id]?.correct).length;
  return {
    day,
    started: Boolean(row),
    available,
    source: row?.source || null,
    title: row?.title || "",
    paragraphs: row ? (JSON.parse(row.paragraphs_json) as string[]) : [],
    words: row ? (JSON.parse(row.words_json) as StoryWord[]) : [],
    xp: Number(row?.xp || 0),
    summary: {
      total: questions.length,
      answered,
      correct,
      done: questions.length > 0 && answered >= questions.length,
    },
    questions: questions.map((q) => ({
      id: q.id,
      word_id: q.word_id,
      prompt: q.prompt,
      options: q.options,
      answered: Boolean(answers[q.id]),
      correct: answers[q.id] ? answers[q.id].correct : null,
      correct_answer: answers[q.id] ? q.correct_answer : null,
    })),
  };
}

/** Card peek: availability + done state; never generates a story. */
export function peekWordStory(childId: string) {
  const today = dayKey();
  const row = loadRow(childId, today);
  if (row) return publicPayload(today, row, 0);
  const available = storyWords(childId).length;
  return publicPayload(today, undefined, available >= STORY_MIN_WORDS ? available : 0);
}

async function generateStoryText(words: StoryWord[]) {
  try {
    const { generateContentWithRetry, getConfiguredApiKeys, getExtractModel } = await import("./gemini");
    if (getConfiguredApiKeys().length === 0) return null;
    const { text } = await generateContentWithRetry(
      getExtractModel(),
      {
        contents: buildStoryPrompt(words),
        config: { temperature: 0.4, maxOutputTokens: 700 },
      },
      20000
    );
    return parseAiStory(String(text || ""), words);
  } catch {
    return null;
  }
}

/** Build (once per day) and return today's story. */
export async function startWordStory(childId: string) {
  const today = dayKey();
  const existing = loadRow(childId, today);
  if (existing) return publicPayload(today, existing, 0);
  const words = storyWords(childId);
  if (words.length < STORY_MIN_WORDS) return publicPayload(today, undefined, 0);

  const ai = await generateStoryText(words);
  const story = ai || buildFallbackStory(words);
  const questions = buildStoryQuestions(words, `${childId}:${today}`);
  const now = nowIso();
  db()
    .prepare(
      `INSERT OR IGNORE INTO word_stories
         (child_id, day, title, paragraphs_json, words_json, questions_json, answers_json, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, '{}', ?, ?, ?)`
    )
    .run(
      childId,
      today,
      story.title,
      JSON.stringify(story.paragraphs),
      JSON.stringify(words),
      JSON.stringify(questions),
      ai ? "gemini" : "fallback",
      now,
      now
    );
  // A parallel start may have won the insert; always serve the stored row.
  return publicPayload(today, loadRow(childId, today), words.length);
}

export function answerStoryQuestion(childId: string, questionId: string, answer: string) {
  const today = dayKey();
  const row = loadRow(childId, today);
  if (!row) return { ok: false as const, error: "ابدأ قصة النهارده الأول" };
  const questions = JSON.parse(row.questions_json) as StoryQuestion[];
  const answers = JSON.parse(row.answers_json) as Answers;
  const question = questions.find((q) => q.id === questionId);
  if (!question) return { ok: false as const, error: "السؤال مش موجود في قصة النهارده" };
  if (answers[questionId]) {
    return {
      ok: true as const,
      correct: answers[questionId].correct,
      correctAnswer: question.correct_answer,
      already: true,
      payload: publicPayload(today, row, 0),
    };
  }
  const correct = isRightAnswer(String(answer || ""), question.correct_answer);
  recordWordProgress(question.word_id, correct, "story", childId);
  answers[questionId] = { answer: String(answer || ""), correct };
  const done = questions.every((q) => answers[q.id]);
  let xp = Number(row.xp || 0);
  if (done && !row.completed_at) {
    xp = awardActivityXp(childId, "word-story", 10, today);
  }
  db()
    .prepare(
      "UPDATE word_stories SET answers_json = ?, completed_at = COALESCE(completed_at, ?), xp = ?, updated_at = ? WHERE child_id = ? AND day = ?"
    )
    .run(JSON.stringify(answers), done ? nowIso() : null, xp, nowIso(), childId, today);
  return {
    ok: true as const,
    correct,
    correctAnswer: question.correct_answer,
    already: false,
    payload: publicPayload(today, loadRow(childId, today), 0),
  };
}
