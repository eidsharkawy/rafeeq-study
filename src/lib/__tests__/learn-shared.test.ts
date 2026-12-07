import { describe, expect, it } from "vitest";
import { formatClock, isRightAnswer, normalizeAnswer } from "../learn-shared";

describe("normalizeAnswer", () => {
  it("trims and lowercases", () => {
    expect(normalizeAnswer("  Apple ")).toBe("apple");
    expect(normalizeAnswer("HELLO")).toBe("hello");
  });

  it("converts Arabic-Indic and extended Arabic digits to Latin digits", () => {
    expect(normalizeAnswer("٣")).toBe("3");
    expect(normalizeAnswer("١٢٣")).toBe("123");
    expect(normalizeAnswer("۵")).toBe("5");
  });

  it("strips Arabic diacritics", () => {
    expect(normalizeAnswer("مُحَمَّد")).toBe("محمد");
  });

  it("normalizes alef forms, alef maksura and taa marbuta", () => {
    expect(normalizeAnswer("أحمد")).toBe("احمد");
    expect(normalizeAnswer("إلى")).toBe("الي");
    expect(normalizeAnswer("موسى")).toBe("موسي");
    expect(normalizeAnswer("مدرسة")).toBe("مدرسه");
  });

  it("strips punctuation and collapses whitespace", () => {
    expect(normalizeAnswer("hello, world!")).toBe("hello world");
    expect(normalizeAnswer("a   b\tc")).toBe("a b c");
  });

  it("returns empty string for empty or blank input", () => {
    expect(normalizeAnswer("")).toBe("");
    expect(normalizeAnswer("   ")).toBe("");
  });
});

describe("isRightAnswer", () => {
  it("matches identical answers", () => {
    expect(isRightAnswer("apple", "apple")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isRightAnswer("Apple", "apple")).toBe(true);
  });

  it("matches across Arabic letter variants", () => {
    expect(isRightAnswer("أحمد", "احمد")).toBe(true);
    expect(isRightAnswer("مدرسة", "مدرسه")).toBe(true);
  });

  it("matches Arabic-Indic digits against Latin digits", () => {
    expect(isRightAnswer("٣", "3")).toBe(true);
  });

  it("rejects wrong answers", () => {
    expect(isRightAnswer("banana", "apple")).toBe(false);
  });

  it("never accepts an empty given answer, even when the correct answer is empty", () => {
    expect(isRightAnswer("", "")).toBe(false);
    expect(isRightAnswer("   ", "apple")).toBe(false);
  });
});

describe("formatClock", () => {
  it("formats zero and whole minutes", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(60)).toBe("1:00");
    expect(formatClock(600)).toBe("10:00");
  });

  it("pads seconds", () => {
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(9)).toBe("0:09");
  });

  it("rounds fractional seconds", () => {
    expect(formatClock(90.6)).toBe("1:31");
    expect(formatClock(59.5)).toBe("1:00");
  });

  it("clamps negative values to zero", () => {
    expect(formatClock(-30)).toBe("0:00");
  });
});
