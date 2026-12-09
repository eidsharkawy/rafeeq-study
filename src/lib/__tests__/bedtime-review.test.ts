import { describe, expect, it } from "vitest";
import {
  bedtimeSummary,
  buildWordMeaningOptions,
  pickBedtimeItems,
  type BedtimeQuestionCandidate,
  type BedtimeWordCandidate,
} from "../bedtime-review-core";

const q = (id: string, today = false): BedtimeQuestionCandidate => ({
  question_id: id,
  wrong_today: today,
  wrong_count: 1,
});
const w = (id: string, source: "today" | "weak" = "weak"): BedtimeWordCandidate => ({
  word_id: id,
  word: `word${id}`,
  meaning_ar: `معنى${id}`,
  emoji: "📝",
  source,
});

describe("راجع قبل ما تنام — اختيار الخمسة", () => {
  it("mixes up to 3 notebook questions with 2 words", () => {
    const picks = pickBedtimeItems([q("1", true), q("2"), q("3"), q("4")], [w("1", "today"), w("2"), w("3")], "seed");
    expect(picks).toHaveLength(5);
    expect(picks.filter((p) => p.kind === "question")).toHaveLength(3);
    expect(picks.filter((p) => p.kind === "word")).toHaveLength(2);
  });

  it("fills from words alone when there are no mistakes", () => {
    const picks = pickBedtimeItems([], [w("1"), w("2"), w("3"), w("4"), w("5"), w("6")], "seed");
    expect(picks).toHaveLength(5);
    expect(picks.every((p) => p.kind === "word")).toBe(true);
  });

  it("fills from questions alone when there are no words", () => {
    const picks = pickBedtimeItems([q("1"), q("2"), q("3"), q("4"), q("5"), q("6")], [], "seed");
    expect(picks).toHaveLength(5);
    expect(picks.every((p) => p.kind === "question")).toBe(true);
  });

  it("returns whatever exists when material is scarce, and empty when none", () => {
    expect(pickBedtimeItems([q("1")], [w("1")], "seed")).toHaveLength(2);
    expect(pickBedtimeItems([], [], "seed")).toEqual([]);
  });

  it("dedupes questions and identical word texts", () => {
    const dupWord = { ...w("2"), word: "word1" };
    const picks = pickBedtimeItems([q("1"), q("1")], [w("1"), dupWord], "seed");
    expect(picks).toHaveLength(2);
  });

  it("is deterministic for the same child+day seed", () => {
    const a = pickBedtimeItems([q("1"), q("2"), q("3")], [w("1"), w("2")], "child:2026-12-09");
    const b = pickBedtimeItems([q("1"), q("2"), q("3")], [w("1"), w("2")], "child:2026-12-09");
    expect(a).toEqual(b);
  });
});

describe("راجع قبل ما تنام — اختيارات معنى الكلمة", () => {
  it("builds 4 options including the correct meaning, from the child's words only", () => {
    const pool = [w("1"), w("2"), w("3"), w("4"), w("5")];
    const options = buildWordMeaningOptions(pool[0], pool, "seed");
    expect(options).toHaveLength(4);
    expect(options).toContain("معنى1");
    expect(new Set(options).size).toBe(4);
  });

  it("returns null instead of inventing distractors when the pool is tiny", () => {
    expect(buildWordMeaningOptions(w("1"), [w("1"), w("2")], "seed")).toBeNull();
  });
});

describe("راجع قبل ما تنام — الملخص", () => {
  it("marks done only when all answered and picks a closing message", () => {
    expect(bedtimeSummary(5, 3, 3).done).toBe(false);
    expect(bedtimeSummary(5, 5, 5).message).toContain("كلها صح");
    expect(bedtimeSummary(0, 0, 0).message).toContain("يومك نضيف");
  });
});
