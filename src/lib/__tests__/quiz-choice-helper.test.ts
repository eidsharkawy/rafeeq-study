import { describe, expect, it, vi } from "vitest";
import {
  CHOICE_ONLY_SQL,
  ensureChoiceQuestion,
  isChoiceQuestionRow,
  isCorruptChoiceQuestion,
} from "../quiz-choice-helper";

describe("CHOICE_ONLY_SQL", () => {
  it("accepts true/false questions and mcq questions with options", () => {
    expect(CHOICE_ONLY_SQL).toContain("true_false");
    expect(CHOICE_ONLY_SQL).toContain("mcq");
  });
});

describe("isChoiceQuestionRow", () => {
  it("accepts true/false questions with no options", () => {
    expect(isChoiceQuestionRow("true_false", [])).toBe(true);
  });

  it("accepts mcq questions with at least two non-empty options", () => {
    expect(isChoiceQuestionRow("mcq", ["تفاحة", "موز"])).toBe(true);
    expect(isChoiceQuestionRow("mcq", ["a", "b", "c", "d"])).toBe(true);
  });

  it("rejects mcq questions with fewer than two usable options", () => {
    expect(isChoiceQuestionRow("mcq", [])).toBe(false);
    expect(isChoiceQuestionRow("mcq", ["تفاحة"])).toBe(false);
    expect(isChoiceQuestionRow("mcq", ["تفاحة", "   "])).toBe(false);
    expect(isChoiceQuestionRow("mcq", ["", ""])).toBe(false);
  });

  it("rejects fill-in-the-blank and unknown question types", () => {
    expect(isChoiceQuestionRow("fill_blank", ["تفاحة", "موز"])).toBe(false);
    expect(isChoiceQuestionRow("essay", ["a", "b"])).toBe(false);
  });
});

describe("isCorruptChoiceQuestion", () => {
  it("is true when the correct answer is missing from two or more options", () => {
    expect(
      isCorruptChoiceQuestion({
        question_type: "mcq",
        options: ["تفاحة", "برتقالة"],
        correct_answer: "موز",
      }),
    ).toBe(true);
  });

  it("is false when the correct answer is among the options", () => {
    expect(
      isCorruptChoiceQuestion({
        question_type: "mcq",
        options: ["تفاحة", "موز", "برتقالة"],
        correct_answer: "موز",
      }),
    ).toBe(false);
  });

  it("is false for true/false questions", () => {
    expect(
      isCorruptChoiceQuestion({
        question_type: "true_false",
        options: [],
        correct_answer: "موز",
      }),
    ).toBe(false);
  });

  it("is false when there are fewer than two options (synthesis path)", () => {
    expect(
      isCorruptChoiceQuestion({
        question_type: "fill_blank",
        options: [],
        correct_answer: "موز",
      }),
    ).toBe(false);
    expect(
      isCorruptChoiceQuestion({
        question_type: "mcq",
        options: ["تفاحة"],
        correct_answer: "موز",
      }),
    ).toBe(false);
  });

  it("agrees with ensureChoiceQuestion's null on corrupt questions", () => {
    const q = {
      id: "q9",
      question_type: "mcq",
      prompt: "؟",
      options: ["تفاحة", "برتقالة"],
      correct_answer: "موز",
    };
    expect(isCorruptChoiceQuestion(q)).toBe(true);
    expect(ensureChoiceQuestion(q, [], "seed-1")).toBeNull();
  });
});

describe("ensureChoiceQuestion", () => {
  const base = {
    id: "q1",
    question_type: "mcq",
    prompt: "ما معنى apple؟",
    options: ["تفاحة", "موز", "برتقالة"],
    correct_answer: "موز",
  };

  it("normalizes true/false questions to صح / خطأ", () => {
    const out = ensureChoiceQuestion(
      { ...base, question_type: "true_false", options: ["anything"] },
      [],
      "seed-1",
    );
    expect(out).toEqual({ question_type: "true_false", options: ["صح", "خطأ"] });
  });

  it("keeps a valid mcq's options and includes the correct answer", () => {
    const out = ensureChoiceQuestion(base, [], "seed-1")!;
    expect(out.question_type).toBe("mcq");
    expect(out.options).toHaveLength(3);
    expect([...out.options].sort()).toEqual(["برتقالة", "تفاحة", "موز"]);
  });

  it("is deterministic for the same seed", () => {
    const a = ensureChoiceQuestion(base, [], "seed-1");
    const b = ensureChoiceQuestion(base, [], "seed-1");
    expect(a).toEqual(b);
  });

  it("returns null and warns when the correct answer is missing from the options", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const out = ensureChoiceQuestion(
        { ...base, options: ["تفاحة", "برتقالة"], correct_answer: "موز" },
        [],
        "seed-1",
      );
      expect(out).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain("q1");
    } finally {
      warn.mockRestore();
    }
  });

  it("returns null and warns when the correct answer is missing from four options", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const out = ensureChoiceQuestion(
        {
          ...base,
          options: ["تفاحة", "برتقالة", "عنب", "فراولة"],
          correct_answer: "موز",
        },
        [],
        "seed-1",
      );
      expect(out).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it("deduplicates options after Arabic normalization", () => {
    const out = ensureChoiceQuestion(
      { ...base, options: ["أحمد", "احمد", "موز"], correct_answer: "موز" },
      [],
      "seed-1",
    )!;
    expect(out.options).toHaveLength(2);
    expect(out.options).toContain("أحمد");
    expect(out.options).toContain("موز");
  });

  it("synthesizes 4 choices for a legacy fill-in-the-blank question", () => {
    const out = ensureChoiceQuestion(
      { ...base, question_type: "fill_blank", options: [], correct_answer: "apple" },
      ["banana", "cherry", "date", "elderberry", "fig"],
      "seed-1",
    )!;
    expect(out.question_type).toBe("mcq");
    expect(out.options).toHaveLength(4);
    expect(out.options).toContain("apple");
    for (const o of out.options) expect(o.trim().length).toBeGreaterThan(0);
    expect(new Set(out.options).size).toBe(4);
  });

  it("uses Arabic fallbacks for an Arabic correct answer with an empty pool", () => {
    const out = ensureChoiceQuestion(
      { ...base, question_type: "fill_blank", options: [], correct_answer: "تفاحة" },
      [],
      "seed-1",
    )!;
    expect(out.question_type).toBe("mcq");
    expect(out.options).toHaveLength(4);
    expect(out.options).toContain("تفاحة");
    expect(out.options.some((o) => /[\u0600-\u06FF]/.test(o))).toBe(true);
  });

  it("uses English fallbacks for a Latin correct answer with an empty pool", () => {
    const out = ensureChoiceQuestion(
      { ...base, question_type: "fill_blank", options: [], correct_answer: "apple" },
      [],
      "seed-1",
    )!;
    expect(out.options).toHaveLength(4);
    expect(out.options).toContain("apple");
  });

  it("prefers prepositions when the correct answer is a preposition", () => {
    const out = ensureChoiceQuestion(
      { ...base, question_type: "fill_blank", options: [], correct_answer: "on" },
      [],
      "seed-1",
    )!;
    expect(out.options).toHaveLength(4);
    expect(out.options).toContain("on");
    const prepositions = ["on", "in", "at", "to", "for", "with", "by", "from", "of", "under", "over"];
    expect(out.options.every((o) => prepositions.includes(o))).toBe(true);
  });

  it("is deterministic for synthesized choices with the same seed", () => {
    const q = { ...base, question_type: "fill_blank", options: [], correct_answer: "apple" };
    const pool = ["banana", "cherry", "date", "elderberry"];
    expect(ensureChoiceQuestion(q, pool, "seed-9")).toEqual(
      ensureChoiceQuestion(q, pool, "seed-9"),
    );
  });
});
