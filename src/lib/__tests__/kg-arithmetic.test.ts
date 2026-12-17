import { describe, expect, it } from "vitest";
import { kgArithmeticHref, kgArithmeticUnitId, makeKgArithmeticRounds, makeRounds, type KgUnit } from "../kg-engine";
import { gameModeAllowedForSubject } from "../subject-games";

const arabicToNumber = (s: string) =>
  Number(s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));

describe("English-only word games for older children", () => {
  it("hides word-catch and listen-pick outside English, keeps other games", () => {
    for (const mode of ["word-catch", "listen-pick"]) {
      expect(gameModeAllowedForSubject(mode, "english")).toBe(true);
      expect(gameModeAllowedForSubject(mode, "math")).toBe(false);
      expect(gameModeAllowedForSubject(mode, "arabic")).toBe(false);
      expect(gameModeAllowedForSubject(mode, null, true)).toBe(true);
    }
    expect(gameModeAllowedForSubject("memory-flip", "math")).toBe(true);
    expect(gameModeAllowedForSubject("subject-quiz", "science")).toBe(true);
  });
});

describe("KG picture addition and subtraction", () => {
  it("generates many progressive KG1 rounds within 10 with correct answers", () => {
    const rounds = makeKgArithmeticRounds("lib:kg1", "child-a:1");
    expect(rounds).toHaveLength(10);
    expect(rounds.filter((r) => r.mode === "pic_add")).toHaveLength(5);
    expect(rounds.filter((r) => r.mode === "pic_sub")).toHaveLength(5);
    for (const r of rounds) {
      const left = r.item.left_count!;
      const right = r.item.right_count!;
      const answer = arabicToNumber(r.item.answer);
      expect(answer).toBe(r.mode === "pic_add" ? left + right : left - right);
      expect(answer).toBeGreaterThanOrEqual(0);
      expect(Math.max(left, answer)).toBeLessThanOrEqual(10);
      expect(r.options).toHaveLength(3);
      expect(new Set(r.options.map((o) => o.label)).size).toBe(3);
      expect(r.options.some((o) => o.id === r.answerId)).toBe(true);
      expect(r.speakText).toMatch(/زائد|ناقص/);
      // Spoken form: question word كم, number words, vocalized commands.
      expect(r.speakText).toMatch(/^كم يساوي .+ (زائد|ناقص) .+؟ عُدَّ الصور .+ ثم اِخْتَرْ الإجابة\.$/);
      expect(r.speakText).not.toMatch(/\d|[٠-٩]|كيلومتر/);
    }
  });

  it("generates KG2 rounds progressing to 20 and varies by seed", () => {
    const a = makeKgArithmeticRounds("lib:kg2", "child-a:1");
    const b = makeKgArithmeticRounds("lib:kg2", "child-a:2");
    expect(a).toHaveLength(12);
    expect(a.map((r) => r.id)).not.toEqual(b.map((r) => r.id));
    for (const r of a) {
      expect(r.options).toHaveLength(4);
      expect(Math.max(r.item.left_count!, arabicToNumber(r.item.answer))).toBeLessThanOrEqual(20);
    }
    expect(Math.max(...a.map((r) => Math.max(r.item.left_count!, arabicToNumber(r.item.answer))))).toBeGreaterThan(10);
  });

  it("deep-links straight to arithmetic practice for each KG library", () => {
    expect(kgArithmeticUnitId("lib:kg1")).toBe("kg1-mth-01");
    expect(kgArithmeticUnitId("lib:kg2")).toBe("kg2-mth-01");
    expect(kgArithmeticHref("lib:kg1")).toBe("/kg/kg1-mth-01?practice=arithmetic");
    expect(kgArithmeticHref("lib:kg2")).toBe("/kg/kg2-mth-01?practice=arithmetic");
  });

  it("mixes generated arithmetic into every KG math test", () => {
    const unit: KgUnit = {
      id: "kg1-mth-test",
      library_id: "lib:kg1",
      track: "math_book",
      title: "رياضيات",
      subtitle: "",
      icon: "🧮",
      color: "#2457A7",
      sort_order: 1,
      activities: ["math_quiz"],
      items: [
        {
          id: "book-1",
          mode: "count_pic",
          prompt: "عد",
          speak_text: "عد الصور",
          emoji: "🍎",
          count: 3,
          answer: "٣",
          choices: ["٢", "٣", "٤"],
        },
      ],
    };
    const rounds = makeRounds(unit, "math_quiz", { seed: "mix" });
    expect(rounds.filter((r) => r.kind === "math_quiz" && (r.mode === "pic_add" || r.mode === "pic_sub"))).toHaveLength(4);
  });
});
