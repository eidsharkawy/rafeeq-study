import { describe, expect, it } from "vitest";
import {
  approvedCustomQuestions,
  normalizeProposedQuestions,
  questionsFromText,
} from "../homework-photo-questions";

describe("questionsFromText (local rule-based parser)", () => {
  it("parses an explicit MCQ block with a marked correct answer", () => {
    const qs = questionsFromText(
      ["ما عاصمة مصر؟", "أ) الإسكندرية", "ب) القاهرة *", "ج) الجيزة", "د) الأقصر"].join("\n")
    );
    expect(qs).toHaveLength(1);
    expect(qs[0].prompt).toBe("ما عاصمة مصر؟");
    expect(qs[0].options).toEqual(["الإسكندرية", "القاهرة", "الجيزة", "الأقصر"]);
    expect(qs[0].correct).toBe(1);
  });

  it("skips MCQ blocks with no marked answer instead of guessing", () => {
    const qs = questionsFromText(["ما عاصمة مصر؟", "أ) الإسكندرية", "ب) القاهرة"].join("\n"));
    expect(qs).toHaveLength(0);
  });

  it("turns definitions into MCQs using the other definitions as distractors", () => {
    const qs = questionsFromText(
      ["الفاعل هو الاسم المرفوع الذي قام بالفعل.", "المفعول به هو الاسم المنصوب الذي وقع عليه الفعل."].join("\n")
    );
    expect(qs).toHaveLength(2);
    for (const q of qs) {
      expect(q.options).toHaveLength(2);
      expect(q.options[q.correct]).toContain("الاسم");
    }
    expect(qs[0].options[qs[0].correct]).toContain("المرفوع");
    expect(qs[1].options[qs[1].correct]).toContain("المنصوب");
  });

  it("needs at least two definitions before inventing distractors", () => {
    expect(questionsFromText("الفاعل هو الاسم المرفوع الذي قام بالفعل.")).toHaveLength(0);
  });

  it("parses true/false lines and flags the default answer for review", () => {
    const qs = questionsFromText("صح أم خطأ: الشمس تشرق من الشرق");
    expect(qs).toHaveLength(1);
    expect(qs[0].kind).toBe("true_false");
    expect(qs[0].options).toEqual(["صح", "خطأ"]);
    expect(qs[0].explanation).toContain("راجعها");
  });

  it("returns nothing for plain prose rather than guessing", () => {
    expect(questionsFromText("درس اليوم عن الكسور وأهميتها في الحياة اليومية")).toHaveLength(0);
  });
});

describe("normalizeProposedQuestions (AI output sanitation)", () => {
  it("drops invalid and duplicate proposals, resolves correct_answer text", () => {
    const qs = normalizeProposedQuestions([
      { prompt: "كم ٢+٢؟", options: ["٣", "٤"], correct_answer: "٤" },
      { prompt: "كم ٢+٢؟", options: ["٣", "٤"], correct: 1 },
      { prompt: "سؤال ناقص؟", options: ["واحد"], correct: 0 },
      { prompt: "سؤال بلا إجابة؟", options: ["أ", "ب"] },
      { prompt: "اختيارات مكررة؟", options: ["أ", "أ"], correct: 0 },
      "مش كائن",
    ]);
    expect(qs).toHaveLength(1);
    expect(qs[0].correct).toBe(1);
  });
});

describe("approvedCustomQuestions (no publish without approval)", () => {
  const good = { prompt: "ما عاصمة مصر؟", options: ["القاهرة", "الجيزة"], correct: 0, explanation: "" };

  it("accepts explicitly approved questions", () => {
    const r = approvedCustomQuestions([{ ...good, approved: true }]);
    expect("custom" in r && r.custom).toHaveLength(1);
  });

  it("rejects a question without the explicit approval flag", () => {
    const r = approvedCustomQuestions([good]);
    expect("error" in r && r.error).toContain("مش معتمد");
  });

  it("rejects the whole batch when even one question is unapproved", () => {
    const r = approvedCustomQuestions([
      { ...good, approved: true },
      { prompt: "سؤال تاني؟", options: ["أ", "ب"], correct: 0, approved: false },
    ]);
    expect("error" in r).toBe(true);
  });

  it("rejects empty submissions and malformed approved questions", () => {
    expect("error" in approvedCustomQuestions([])).toBe(true);
    expect("error" in approvedCustomQuestions(undefined)).toBe(true);
    expect(
      "error" in approvedCustomQuestions([{ prompt: "؟", options: ["أ"], correct: 0, approved: true }])
    ).toBe(true);
  });
});
