import { describe, expect, it } from "vitest";
import { flashcardFaces, gameWordsFor, subjectGamePairs } from "../subject-games";
import { MEMORY_PREVIEW_SECONDS } from "../memory-preview";
import type { QuizQuestion, StudyCard } from "../types";

const card = (id: string, front: string, back: string): StudyCard => ({
  id, folder_id: "f1", front, back, hint: "", mastery_level: 0, created_at: "",
});
const question = (id: string, prompt: string, correct: string): QuizQuestion => ({
  id, folder_id: "f1", question_type: "mcq", prompt,
  options: [correct, "غلط"], correct_answer: correct,
  explanation_ar: "", difficulty: 1, created_at: "",
});

describe("subject games for every material", () => {
  it("builds pairs from concept cards and questions of any subject", () => {
    const pairs = subjectGamePairs("f1",
      [card("c1", "ما المقصود بالمخطط؟", "رسم مصغر من الأعلى")],
      [question("q1", "كم عدد الاتجاهات الأصلية؟", "أربعة")]);
    expect(pairs).toHaveLength(2);
    expect(pairs[0].word).toBe("رسم مصغر من الأعلى");
    expect(pairs[1].meaning_ar).toContain("الاتجاهات");
  });

  it("skips long answers and duplicates", () => {
    const pairs = subjectGamePairs("f1",
      [card("c1", "سؤال", "أ".repeat(80)), card("c2", "سؤال تاني", "إجابة"), card("c3", "سؤال تالت", "إجابة")],
      []);
    expect(pairs).toHaveLength(1);
  });

  it("prefers real vocab words when present", () => {
    const words = subjectGamePairs("f1", [card("c1", "معنى", "كلمة"), card("c2", "معنى٢", "كلمة٢")], []);
    expect(gameWordsFor("f1", words, [], [])).toBe(words);
    expect(gameWordsFor("f1", [], [card("c1", "أ", "ب"), card("c2", "ج", "د")], [])).toHaveLength(2);
  });

  it("flash card shows the question first and the answer on flip, for every subject", () => {
    const [fromCard, fromQuestion] = subjectGamePairs("f1",
      [card("c1", "ما المقصود بالمخطط؟", "رسم مصغر من الأعلى")],
      [question("q1", "كم عدد الاتجاهات الأصلية؟", "أربعة")]);
    expect(flashcardFaces(fromCard)).toEqual({ subject: true, front: "ما المقصود بالمخطط؟", back: "رسم مصغر من الأعلى" });
    expect(flashcardFaces(fromQuestion)).toEqual({ subject: true, front: "كم عدد الاتجاهات الأصلية؟", back: "أربعة" });
    const vocab = { ...fromCard, id: "w1", word: "apple", meaning_ar: "تفاحة" };
    expect(flashcardFaces(vocab)).toEqual({ subject: false, front: "apple", back: "تفاحة" });
  });

  it("memory preview lasts 10 seconds", () => {
    expect(MEMORY_PREVIEW_SECONDS).toBe(10);
  });
});
