import { describe, expect, it } from "vitest";
import {
  fallbackLifeExample,
  focusCompletionOk,
  formatCountdown,
  isFocusMinutes,
  masteryBand,
  missedStudyDays,
  nextFontScale,
  nextMistakeState,
  questionSpeechSegments,
  rewardProgress,
  speechSegments,
  validateRewardInput,
} from "../eight-ideas-core";

describe("دفتر الأخطاء", () => {
  it("wrong opens an entry, two correct in a row master it", () => {
    let s = nextMistakeState(null, false);
    expect(s).toEqual({ status: "open", wrongCount: 1, correctStreak: 0 });
    s = nextMistakeState(s, true);
    expect(s?.status).toBe("open");
    expect(s?.correctStreak).toBe(1);
    s = nextMistakeState(s, true);
    expect(s?.status).toBe("mastered");
  });
  it("a new mistake reopens a mastered entry and resets the streak", () => {
    const mastered = { status: "mastered" as const, wrongCount: 3, correctStreak: 2 };
    expect(nextMistakeState(mastered, false)).toEqual({ status: "open", wrongCount: 4, correctStreak: 0 });
    expect(nextMistakeState(mastered, true)).toBe(mastered);
    expect(nextMistakeState(null, true)).toBeNull();
  });
  it("wrong between correct answers resets the streak", () => {
    let s = nextMistakeState(null, false);
    s = nextMistakeState(s, true);
    s = nextMistakeState(s, false);
    expect(s?.correctStreak).toBe(0);
    expect(s?.wrongCount).toBe(2);
  });
});

describe("خريطة الضعف", () => {
  it("bands by last-result accuracy", () => {
    expect(masteryBand(0, 0)).toBe("none");
    expect(masteryBand(10, 3)).toBe("weak");
    expect(masteryBand(10, 5)).toBe("medium");
    expect(masteryBand(10, 7)).toBe("medium");
    expect(masteryBand(10, 8)).toBe("strong");
  });
});

describe("قراءة الأسئلة صوتياً", () => {
  it("splits Arabic and English runs with their own voices", () => {
    const segs = speechSegments("ما معنى كلمة apple؟");
    expect(segs.some((s) => s.lang === "en-US" && s.text.includes("apple"))).toBe(true);
    expect(segs.some((s) => s.lang === "ar-EG")).toBe(true);
  });
  it("reads the prompt then lettered options", () => {
    const segs = questionSpeechSegments("اختر الإجابة الصحيحة", ["تفاحة", "موزة"], "mcq");
    const joined = segs.map((s) => s.text).join(" | ");
    expect(joined).toContain("الاختيار أ");
    expect(joined).toContain("الاختيار ب");
  });
  it("true/false gets صح/خطأ options even when none stored", () => {
    const segs = questionSpeechSegments("الشمس تشرق من الشرق", [], "true_false");
    expect(segs.map((s) => s.text).join(" ")).toContain("صح");
  });
});

describe("مؤقت التركيز", () => {
  it("only 15/25 minutes, completion needs the real time", () => {
    expect(isFocusMinutes(15)).toBe(true);
    expect(isFocusMinutes(25)).toBe(true);
    expect(isFocusMinutes(10)).toBe(false);
    expect(focusCompletionOk(15, 15 * 60)).toBe(true);
    expect(focusCompletionOk(15, 60)).toBe(false);
    expect(formatCountdown(15 * 60)).toBe("15:00");
    expect(formatCountdown(61)).toBe("01:01");
  });
});

describe("مكافآت ولي الأمر", () => {
  it("progress counts from the baseline", () => {
    expect(rewardProgress("stars", 50, 120, 145)).toEqual({ done: 25, target: 50, pct: 50, achieved: false });
    expect(rewardProgress("study_days", 5, 0, 5).achieved).toBe(true);
    expect(rewardProgress("stars", 10, 100, 90).done).toBe(0);
  });
  it("validates input", () => {
    expect(validateRewardInput({ title: "لعبة", kind: "stars", target: 50 }).ok).toBe(true);
    expect(validateRewardInput({ title: "", kind: "stars", target: 50 }).ok).toBe(false);
    expect(validateRewardInput({ title: "لعبة", kind: "x", target: 50 }).ok).toBe(false);
    expect(validateRewardInput({ title: "لعبة", kind: "stars", target: 0 }).ok).toBe(false);
  });
});

describe("تنبيه الغياب (الجمعة إجازة)", () => {
  // 2026-12-09 is a Wednesday. Study days Sat..Thu, Friday off.
  it("counts missed completed study days, skipping Friday", () => {
    // Active Saturday 2026-12-05; Sun+Mon+Tue missed, today Wed not counted.
    expect(missedStudyDays("2026-12-09", new Set(["2026-12-05"]))).toBe(3);
    // Active yesterday -> no alert.
    expect(missedStudyDays("2026-12-09", new Set(["2026-12-08"]))).toBe(0);
    // Today is Saturday 2026-12-12, active Thursday 12-10: Friday skipped, 0 missed.
    expect(missedStudyDays("2026-12-12", new Set(["2026-12-10"]))).toBe(0);
    // Active Wednesday 12-09, today Saturday: Thu missed only (Fri off) = 1, no alert yet.
    expect(missedStudyDays("2026-12-12", new Set(["2026-12-09"]))).toBe(1);
  });
  it("does not flag days before the child was created", () => {
    expect(missedStudyDays("2026-12-09", new Set(), "2026-12-08")).toBe(1);
  });
});

describe("مثال من الحياة (احتياطي من غير اختراع)", () => {
  it("restates the stored example only", () => {
    const text = fallbackLifeExample(
      { idea: "الجمع يعني نزود", examples: [{ problem: "3 + 2", steps: ["نبدأ بـ3", "نزود 2"], answer: "5" }] },
      1
    );
    expect(text).toContain("3 + 2");
    expect(text).toContain("5");
  });
  it("falls back to the idea, empty when nothing stored", () => {
    expect(fallbackLifeExample({ idea: "فكرة الدرس" }, 2)).toContain("فكرة الدرس");
    expect(fallbackLifeExample(null, 1)).toBe("");
  });
});

describe("العرض", () => {
  it("font scale cycles normal -> large -> xlarge", () => {
    expect(nextFontScale("normal")).toBe("large");
    expect(nextFontScale("large")).toBe("xlarge");
    expect(nextFontScale("xlarge")).toBe("normal");
  });
});
