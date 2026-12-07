import { describe, expect, it } from "vitest";
import {
  buildSmartQuizQuestions,
  DEFAULT_MIN_QUIZ_QUESTIONS,
  estimateSmartQuizCount,
} from "../quiz-builder";
import type { QuizQuestion, StudyCard, VocabWord } from "../types";

function word(overrides: Partial<VocabWord> & { id: string }): VocabWord {
  return {
    folder_id: "f1",
    word: "apple",
    meaning_ar: "تفاحة",
    phonetic_ar: "",
    syllables: "",
    part_of_speech: "",
    example_en: "",
    example_ar: "",
    emoji: "🍎",
    difficulty: 1,
    mastery_level: 0,
    correct_count: 0,
    wrong_count: 0,
    next_review_at: null,
    created_at: "",
    ...overrides,
  };
}

function card(overrides: Partial<StudyCard> & { id: string }): StudyCard {
  return {
    folder_id: "f1",
    front: "سؤال",
    back: "جواب",
    hint: "",
    mastery_level: 0,
    created_at: "",
    ...overrides,
  };
}

function question(overrides: Partial<QuizQuestion> & { id: string }): QuizQuestion {
  return {
    folder_id: "f1",
    question_type: "mcq",
    prompt: "سؤال؟",
    options: ["أ", "ب"],
    correct_answer: "أ",
    explanation_ar: "",
    difficulty: 1,
    created_at: "",
    ...overrides,
  };
}

describe("estimateSmartQuizCount", () => {
  it("returns the saved count once it reaches the target", () => {
    expect(estimateSmartQuizCount(12, 0, 0)).toBe(12);
    expect(estimateSmartQuizCount(10, 5, 5)).toBe(10);
  });

  it("returns the saved count when there is nothing to synthesize from", () => {
    expect(estimateSmartQuizCount(0, 0, 0)).toBe(0);
    expect(estimateSmartQuizCount(3, 0, 0)).toBe(3);
  });

  it("adds words and cards up to the target", () => {
    expect(estimateSmartQuizCount(3, 5, 0)).toBe(8);
    expect(estimateSmartQuizCount(8, 5, 5)).toBe(10);
  });

  it("counts a single word as one extra question", () => {
    expect(estimateSmartQuizCount(3, 1, 0)).toBe(4);
  });

  it("needs at least two cards to count them", () => {
    expect(estimateSmartQuizCount(3, 0, 1)).toBe(3);
    expect(estimateSmartQuizCount(3, 0, 2)).toBe(5);
  });

  it("respects a custom target", () => {
    expect(estimateSmartQuizCount(2, 4, 0, 5)).toBe(5);
    expect(estimateSmartQuizCount(2, 1, 0, 5)).toBe(3);
  });

  it("defaults the target to 10", () => {
    expect(DEFAULT_MIN_QUIZ_QUESTIONS).toBe(10);
  });
});

describe("buildSmartQuizQuestions", () => {
  it("returns base questions unchanged when they already reach the target", () => {
    const base = Array.from({ length: 10 }, (_, i) =>
      question({ id: `q${i}`, prompt: `سؤال ${i}` }),
    );
    const out = buildSmartQuizQuestions({ folderId: "f1", questions: base, words: [], cards: [] });
    expect(out).toHaveLength(10);
    expect(out.map((q) => q.prompt)).toEqual(base.map((q) => q.prompt));
  });

  it("returns an empty list when there is nothing to build from", () => {
    expect(
      buildSmartQuizQuestions({ folderId: "f1", questions: [], words: [], cards: [] }),
    ).toEqual([]);
  });

  it("builds one mcq per word with the correct answer among the options", () => {
    const words = [
      word({ id: "w1", word: "apple", meaning_ar: "تفاحة" }),
      word({ id: "w2", word: "book", meaning_ar: "كتاب" }),
    ];
    const out = buildSmartQuizQuestions({ folderId: "f1", questions: [], words, cards: [] });
    expect(out).toHaveLength(2);
    for (const q of out) {
      expect(q.folder_id).toBe("f1");
      expect(q.options).toContain(q.correct_answer);
      expect(new Set(q.options).size).toBe(q.options.length);
    }
  });

  it("rotates question formats across words (mcq, mcq, true/false, fill-blank)", () => {
    const words = [
      word({ id: "w1", word: "apple", meaning_ar: "تفاحة" }),
      word({ id: "w2", word: "book", meaning_ar: "كتاب" }),
      word({ id: "w3", word: "cat", meaning_ar: "قطة" }),
      word({ id: "w4", word: "dog", meaning_ar: "كلب" }),
    ];
    const out = buildSmartQuizQuestions({
      folderId: "f1",
      questions: [],
      words,
      cards: [],
      minTarget: 4,
    });
    expect(out.map((q) => q.question_type)).toEqual([
      "mcq",
      "mcq",
      "true_false",
      "fill_blank",
    ]);
    const tf = out[2];
    expect(tf.options).toEqual(["صح", "خطأ"]);
    expect(["صح", "خطأ"]).toContain(tf.correct_answer);
    const fb = out[3];
    expect(fb.options).toEqual([]);
    expect(fb.correct_answer).toBeTruthy();
  });

  it("puts weak words before strong words", () => {
    const words = [
      word({ id: "strong", word: "strong", meaning_ar: "قوي", mastery_level: 5, correct_count: 10, wrong_count: 0 }),
      word({ id: "weak", word: "zebra", meaning_ar: "حمار وحشي", mastery_level: 0, correct_count: 0, wrong_count: 3 }),
    ];
    const out = buildSmartQuizQuestions({
      folderId: "f1",
      questions: [],
      words,
      cards: [],
      minTarget: 1,
    });
    expect(out).toHaveLength(1);
    expect(out[0].prompt).toContain("zebra");
  });

  it("deduplicates words that differ only by case", () => {
    const words = [
      word({ id: "w1", word: "Apple", meaning_ar: "تفاحة" }),
      word({ id: "w2", word: "apple", meaning_ar: "تفاحة" }),
    ];
    const out = buildSmartQuizQuestions({ folderId: "f1", questions: [], words, cards: [] });
    expect(out).toHaveLength(1);
  });

  it("skips words without an Arabic meaning", () => {
    const words = [word({ id: "w1", word: "apple", meaning_ar: "  " })];
    expect(
      buildSmartQuizQuestions({ folderId: "f1", questions: [], words, cards: [] }),
    ).toEqual([]);
  });

  it("builds mcq questions from study cards with the back as the answer", () => {
    const cards = [
      card({ id: "c1", front: "ما عاصمة مصر؟", back: "القاهرة" }),
      card({ id: "c2", front: "ما عاصمة فرنسا؟", back: "باريس" }),
    ];
    const out = buildSmartQuizQuestions({ folderId: "f1", questions: [], words: [], cards });
    expect(out).toHaveLength(2);
    for (const q of out) {
      expect(q.folder_id).toBe("f1");
      expect(q.options).toContain(q.correct_answer);
    }
    expect(out.map((q) => q.correct_answer).sort()).toEqual(["القاهرة", "باريس"]);
  });

  it("needs at least two cards to synthesize from cards", () => {
    const cards = [card({ id: "c1", front: "س؟", back: "ج" })];
    expect(
      buildSmartQuizQuestions({ folderId: "f1", questions: [], words: [], cards }),
    ).toEqual([]);
  });

  it("never repeats a prompt already used by another question", () => {
    const collidingPrompt = 'ما معنى كلمة "apple" بالعربية؟';
    const words = [word({ id: "w1", word: "apple", meaning_ar: "تفاحة" })];
    const cards = [
      card({ id: "c1", front: collidingPrompt, back: "تفاحة" }),
      card({ id: "c2", front: "سؤال عادي", back: "جواب" }),
    ];
    const out = buildSmartQuizQuestions({ folderId: "f1", questions: [], words, cards });
    const prompts = out.map((q) => q.prompt);
    expect(new Set(prompts).size).toBe(prompts.length);
    expect(prompts).toContain("سؤال عادي");
    expect(prompts.filter((p) => p === collidingPrompt)).toHaveLength(1);
  });

  it("keeps base questions first and appends synthetic ones", () => {
    const base = [question({ id: "q0", prompt: "سؤال محفوظ" })];
    const words = [
      word({ id: "w1", word: "apple", meaning_ar: "تفاحة" }),
      word({ id: "w2", word: "book", meaning_ar: "كتاب" }),
    ];
    const out = buildSmartQuizQuestions({ folderId: "f1", questions: base, words, cards: [] });
    expect(out[0].prompt).toBe("سؤال محفوظ");
    expect(out).toHaveLength(3);
  });

  it("generates a fill-blank question for a single short word with no distractor pool", () => {
    const words = [word({ id: "w1", word: "apple", meaning_ar: "تفاحة" })];
    const out = buildSmartQuizQuestions({ folderId: "f1", questions: [], words, cards: [] });
    expect(out).toHaveLength(1);
    expect(out[0].question_type).toBe("fill_blank");
    expect(out[0].options).toEqual([]);
    expect(out[0].correct_answer).toBe("apple");
  });
});
