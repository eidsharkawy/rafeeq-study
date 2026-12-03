import type { QuizQuestion, StudyCard, VocabWord } from "./types";

export const DEFAULT_MIN_QUIZ_QUESTIONS = 10;

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickUniqueDistractors(
  pool: string[],
  excludeNormalized: string,
  count: number
): string[] {
  const seen = new Set<string>([excludeNormalized]);
  const result: string[] = [];
  for (const raw of shuffleArray(pool)) {
    const val = raw.trim();
    const norm = val.toLowerCase();
    if (!val || seen.has(norm)) continue;
    seen.add(norm);
    result.push(val);
    if (result.length >= count) break;
  }
  return result;
}

export function estimateSmartQuizCount(
  savedQuestionsCount: number,
  wordsCount: number,
  cardsCount: number,
  minTarget: number = DEFAULT_MIN_QUIZ_QUESTIONS
): number {
  if (savedQuestionsCount >= minTarget) return savedQuestionsCount;
  const extraWords = wordsCount >= 2 ? wordsCount : wordsCount === 1 ? 1 : 0;
  const extraCards = cardsCount >= 2 ? cardsCount : 0;
  if (extraWords === 0 && extraCards === 0) return savedQuestionsCount;
  return Math.min(minTarget, savedQuestionsCount + extraWords + extraCards);
}

export function buildSmartQuizQuestions(params: {
  folderId: string;
  questions: QuizQuestion[];
  words: VocabWord[];
  cards: StudyCard[];
  minTarget?: number;
}): QuizQuestion[] {
  const minTarget = params.minTarget ?? DEFAULT_MIN_QUIZ_QUESTIONS;
  const baseQuestions = [...params.questions];

  if (baseQuestions.length >= minTarget) {
    return baseQuestions;
  }

  const usedPrompts = new Set(baseQuestions.map((q) => q.prompt.trim().toLowerCase()));
  const synthetic: QuizQuestion[] = [];
  const needed = minTarget - baseQuestions.length;

  // Deduplicate words by lowercase text
  const uniqueWordMap = new Map<string, VocabWord>();
  for (const w of params.words) {
    const wordText = (w.word || "").trim();
    const meaningText = (w.meaning_ar || "").trim();
    if (!wordText || !meaningText) continue;
    const key = wordText.toLowerCase();
    const prev = uniqueWordMap.get(key);
    if (!prev || w.mastery_level < prev.mastery_level) {
      uniqueWordMap.set(key, w);
    }
  }

  const allUniqueWords = Array.from(uniqueWordMap.values());
  const weakTier = shuffleArray(
    allUniqueWords.filter((w) => w.mastery_level < 3 || w.wrong_count > w.correct_count)
  );
  const strongTier = shuffleArray(
    allUniqueWords.filter((w) => !(w.mastery_level < 3 || w.wrong_count > w.correct_count))
  );
  const orderedWords = [...weakTier, ...strongTier];

  const allMeanings = Array.from(new Set(allUniqueWords.map((w) => w.meaning_ar.trim()).filter(Boolean)));
  const allEnglishWords = Array.from(new Set(allUniqueWords.map((w) => w.word.trim()).filter(Boolean)));

  const buildWordQuestion = (w: VocabWord, variantIdx: number): QuizQuestion | null => {
    const word = w.word.trim();
    const meaning = w.meaning_ar.trim();
    const hasMeaningPool = allMeanings.length >= 2;
    const hasWordPool = allEnglishWords.length >= 2;
    const canFillSingle = !word.includes(" ") && word.length <= 16;

    // Select format based on cycle + available distractors
    const formatOrder = [0, 1, 2, 3].map((offset) => (variantIdx + offset) % 4);

    for (const fmt of formatOrder) {
      if (fmt === 0 && hasMeaningPool) {
        const distractors = pickUniqueDistractors(allMeanings, meaning.toLowerCase(), 3);
        if (distractors.length === 0) continue;
        const prompt = `ما معنى كلمة "${word}" بالعربية؟`;
        if (usedPrompts.has(prompt.toLowerCase())) continue;
        usedPrompts.add(prompt.toLowerCase());
        return {
          id: `synth-w-ena-${w.id}-${variantIdx}`,
          folder_id: params.folderId,
          question_type: "mcq",
          prompt,
          options: shuffleArray([meaning, ...distractors]),
          correct_answer: meaning,
          explanation_ar: `${word} تعني ${meaning}${w.example_en ? ` — مثال: ${w.example_en}` : ""}`,
          difficulty: w.difficulty || 1,
          source_page: w.source_page ?? null,
          created_at: w.created_at || "",
        };
      }

      if (fmt === 1 && hasWordPool) {
        const distractors = pickUniqueDistractors(allEnglishWords, word.toLowerCase(), 3);
        if (distractors.length === 0) continue;
        const prompt = `اختر الكلمة الإنجليزية التي تعني "${meaning}":`;
        if (usedPrompts.has(prompt.toLowerCase())) continue;
        usedPrompts.add(prompt.toLowerCase());
        return {
          id: `synth-w-aen-${w.id}-${variantIdx}`,
          folder_id: params.folderId,
          question_type: "mcq",
          prompt,
          options: shuffleArray([word, ...distractors]),
          correct_answer: word,
          explanation_ar: `${word} = ${meaning}`,
          difficulty: w.difficulty || 1,
          source_page: w.source_page ?? null,
          created_at: w.created_at || "",
        };
      }

      if (fmt === 2 && hasMeaningPool) {
        const makeTrue = variantIdx % 2 === 0;
        const other = pickUniqueDistractors(allMeanings, meaning.toLowerCase(), 1)[0];
        if (!makeTrue && !other) continue;
        const shownMeaning = makeTrue ? meaning : other;
        const prompt = `هل معنى كلمة "${word}" هو "${shownMeaning}"؟`;
        if (usedPrompts.has(prompt.toLowerCase())) continue;
        usedPrompts.add(prompt.toLowerCase());
        return {
          id: `synth-w-tf-${w.id}-${variantIdx}`,
          folder_id: params.folderId,
          question_type: "true_false",
          prompt,
          options: ["صح", "خطأ"],
          correct_answer: makeTrue ? "صح" : "خطأ",
          explanation_ar: makeTrue
            ? `صحيح! ${word} تعني ${meaning}.`
            : `خطأ! الصحيح أن ${word} تعني ${meaning}.`,
          difficulty: w.difficulty || 1,
          source_page: w.source_page ?? null,
          created_at: w.created_at || "",
        };
      }

      if (fmt === 3 && (canFillSingle || !hasMeaningPool)) {
        let prompt = `اكتب الكلمة الإنجليزية التي تعني: "${meaning}"`;
        const example = (w.example_en || "").trim();
        if (example) {
          const rx = new RegExp(`\\b${escapeRegExp(word)}\\b`, "i");
          if (rx.test(example)) {
            const masked = example.replace(rx, "_____");
            prompt = `أكمل الجملة بالكلمة الإنجليزية المناسبة (${meaning}):\n${masked}`;
          }
        }
        if (usedPrompts.has(prompt.toLowerCase())) continue;
        usedPrompts.add(prompt.toLowerCase());
        return {
          id: `synth-w-fb-${w.id}-${variantIdx}`,
          folder_id: params.folderId,
          question_type: "fill_blank",
          prompt,
          options: [],
          correct_answer: word,
          explanation_ar: `الإجابة الصحيحة: ${word} (${meaning})`,
          difficulty: w.difficulty || 1,
          source_page: w.source_page ?? null,
          created_at: w.created_at || "",
        };
      }
    }

    return null;
  };

  for (let i = 0; i < orderedWords.length && synthetic.length < needed; i++) {
    const q = buildWordQuestion(orderedWords[i], i);
    if (q) synthetic.push(q);
  }

  // Synthesize from study cards if still needed
  if (synthetic.length < needed && params.cards.length >= 2) {
    const orderedCards = shuffleArray(params.cards.filter((c) => c.front.trim() && c.back.trim()));
    const allBacks = Array.from(new Set(orderedCards.map((c) => c.back.trim())));

    for (let i = 0; i < orderedCards.length && synthetic.length < needed; i++) {
      const card = orderedCards[i];
      const front = card.front.trim();
      const back = card.back.trim();

      if (i % 3 === 2) {
        const makeTrue = i % 2 === 0;
        const otherBack = pickUniqueDistractors(allBacks, back.toLowerCase(), 1)[0];
        if (!makeTrue && !otherBack) continue;
        const shownBack = makeTrue ? back : otherBack;
        const prompt = `صح أم خطأ — ${front}:\n"${shownBack}"`;
        if (usedPrompts.has(prompt.toLowerCase())) continue;
        usedPrompts.add(prompt.toLowerCase());
        synthetic.push({
          id: `synth-c-tf-${card.id}-${i}`,
          folder_id: params.folderId,
          question_type: "true_false",
          prompt,
          options: ["صح", "خطأ"],
          correct_answer: makeTrue ? "صح" : "خطأ",
          explanation_ar: back,
          difficulty: 1,
          source_page: card.source_page ?? null,
          created_at: card.created_at || "",
        });
      } else {
        const distractors = pickUniqueDistractors(allBacks, back.toLowerCase(), 3);
        if (distractors.length === 0) continue;
        const prompt = front;
        if (usedPrompts.has(prompt.toLowerCase())) continue;
        usedPrompts.add(prompt.toLowerCase());
        synthetic.push({
          id: `synth-c-mcq-${card.id}-${i}`,
          folder_id: params.folderId,
          question_type: "mcq",
          prompt,
          options: shuffleArray([back, ...distractors]),
          correct_answer: back,
          explanation_ar: card.hint ? `${back} — تلميح: ${card.hint}` : back,
          difficulty: 1,
          source_page: card.source_page ?? null,
          created_at: card.created_at || "",
        });
      }
    }
  }

  return [...baseQuestions, ...synthetic];
}
