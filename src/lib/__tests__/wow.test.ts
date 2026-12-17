import { describe, expect, it } from "vitest";
import {
  ADVENTURE_CHAPTERS, arithmeticVariant, bankMastered, buildBedtimeStory,
  buildTutorPlan, familyRoomCode, familyStandings, familyWinner,
  honorAnnouncerScript, LAB_EXPERIMENTS, labExperiment, simulatorGrade,
  speechChunks, treasureProgress,
} from "../wow-core";
import { isFeatureNew } from "../new-features";

describe("smart bank arithmetic variants", () => {
  it("recomputes a new addition question with correct options", () => {
    const v = arithmeticVariant("ما ناتج 3 + 4؟", ["6", "7", "8", "9"], "7", "seed1");
    expect(v).not.toBeNull();
    const m = v!.prompt.match(/(\d+) \+ (\d+)/)!;
    expect(Number(m[1]) + Number(m[2])).toBe(Number(v!.correct_answer));
    expect(v!.options).toContain(v!.correct_answer);
    expect(new Set(v!.options).size).toBe(v!.options.length);
    expect(v!.kind).toBe("numbers");
  });
  it("handles multiplication and division exactly", () => {
    const mul = arithmeticVariant("6 × 7 = ؟", ["42", "40", "48"], "42", "s2")!;
    const mm = mul.prompt.match(/(\d+) × (\d+)/)!;
    expect(Number(mm[1]) * Number(mm[2])).toBe(Number(mul.correct_answer));
    const div = arithmeticVariant("20 ÷ 4 = ؟", ["5", "4", "6"], "5", "s3")!;
    const dm = div.prompt.match(/(\d+) ÷ (\d+)/)!;
    expect(Number(dm[1]) / Number(dm[2])).toBe(Number(div.correct_answer));
  });
  it("never invents: non-arithmetic or word options return null", () => {
    expect(arithmeticVariant("ما عاصمة مصر؟", ["القاهرة", "الرياض"], "القاهرة", "s")).toBeNull();
    expect(arithmeticVariant("3 + 4", ["سبعة", "ستة"], "سبعة", "s")).toBeNull();
  });
  it("mastery needs 3 in a row", () => {
    expect(bankMastered(2)).toBe(false);
    expect(bankMastered(3)).toBe(true);
  });
});

describe("adventure + treasure", () => {
  it("has 6 chapters each with a real choice", () => {
    expect(ADVENTURE_CHAPTERS).toHaveLength(6);
    for (const c of ADVENTURE_CHAPTERS) {
      expect(c.choices).toHaveLength(2);
      expect(c.choices[0].outcome).not.toBe(c.choices[1].outcome);
    }
  });
  it("treasure progress counts keys and completion", () => {
    const islands = [
      { unit_id: "a", unit_name: "أ", subject_name: "رياضيات", total: 3, keys: 3, done: true },
      { unit_id: "b", unit_name: "ب", subject_name: "عربي", total: 3, keys: 1, done: false },
    ];
    expect(treasureProgress(islands)).toEqual({ keys: 4, total: 6, pct: 67, treasureReached: false });
    expect(treasureProgress(islands.map((i) => ({ ...i, keys: 3 })) ).treasureReached).toBe(true);
    expect(treasureProgress([]).treasureReached).toBe(false);
  });
});

describe("virtual lab", () => {
  it("three safe experiments with pre/post questions whose answer is an option", () => {
    expect(LAB_EXPERIMENTS.map((e) => e.id)).toEqual(["volcano", "circuit", "plant"]);
    for (const e of LAB_EXPERIMENTS) {
      expect(e.pre.options).toContain(e.pre.correct);
      expect(e.post.options).toContain(e.post.correct);
      expect(e.safety.length).toBeGreaterThan(10);
      expect(e.steps.length).toBeGreaterThanOrEqual(3);
    }
    expect(labExperiment("nope")).toBeNull();
  });
});

describe("mini tutor adaptive plan", () => {
  const base = {
    isFriday: false, subjects: [
      { subject_id: "math", subject_name: "رياضيات", accuracy: 45, attempted: 20 },
      { subject_id: "ar", subject_name: "عربي", accuracy: 90, attempted: 20 },
    ],
    openMistakes: 5, weakWords: 8, dueReview: 6, minutes: 30,
  };
  it("Friday is rest", () => {
    const p = buildTutorPlan({ ...base, isFriday: true, yesterdayAccuracy: 90 });
    expect(p.tasks).toHaveLength(0);
    expect(p.totalMinutes).toBe(0);
  });
  it("struggling yesterday → lighter load, weakest subject first", () => {
    const p = buildTutorPlan({ ...base, yesterdayAccuracy: 40 });
    expect(p.load).toBe("light");
    expect(p.tasks.some((t) => t.kind === "mistakes")).toBe(true);
    expect(p.tasks.find((t) => t.kind === "weak-subject")?.href).toBe("/folder/math");
    expect(p.tasks.some((t) => t.kind === "challenge")).toBe(false);
  });
  it("flying yesterday → challenge task added", () => {
    const p = buildTutorPlan({ ...base, yesterdayAccuracy: 95 });
    expect(p.load).toBe("challenge");
    expect(p.tasks.some((t) => t.kind === "challenge" && t.href === "/exam-simulator")).toBe(true);
  });
  it("parent focus subject wins over weakest", () => {
    const p = buildTutorPlan({ ...base, yesterdayAccuracy: 70, focusSubjectId: "ar" });
    expect(p.tasks.find((t) => t.kind === "weak-subject")?.href).toBe("/folder/ar");
  });
  it("clean slate still gets a light review task", () => {
    const p = buildTutorPlan({ ...base, yesterdayAccuracy: null, openMistakes: 0, weakWords: 0, dueReview: 0, subjects: [] });
    expect(p.tasks).toHaveLength(1);
    expect(p.tasks[0].kind).toBe("review");
  });
});

describe("bedtime story + honor announcer", () => {
  it("story weaves every weak word with its meaning", () => {
    const words = [
      { word: "brave", meaning_ar: "شجاع" },
      { word: "river", meaning_ar: "نهر" },
    ];
    const s = buildBedtimeStory("حازم", words, "seed");
    for (const w of words) {
      expect(s.spoken).toContain(w.word);
      expect(s.spoken).toContain(w.meaning_ar);
    }
    expect(s.spoken).toContain("حازم");
  });
  it("announcer uses only the real numbers given", () => {
    const script = honorAnnouncerScript([
      { name: "حازم", answered: 42, accuracy: 88, activeDays: 4, badges: 2, streak: 3, level: 7 },
      { name: "حذيفة", answered: 0, accuracy: 0, activeDays: 0, badges: 0, streak: 0, level: 2 },
    ], "2026-12-05", "2026-12-09");
    expect(script).toContain("42");
    expect(script).toContain("88");
    expect(script).toContain("حذيفة: لم يبدأ هذا الأسبوع بعد");
  });
  it("announcer starts with the week champion and uses feminine forms for girls", () => {
    const script = honorAnnouncerScript([
      { name: "حذيفة", answered: 1173, accuracy: 69, activeDays: 5, badges: 6, streak: 9, level: 41, rank: 3, weekScore: 61.8 },
      { name: "Reem", answered: 932, accuracy: 90, activeDays: 5, badges: 10, streak: 8, level: 27, rank: 1, weekScore: 93 },
      { name: "حازم", answered: 1184, accuracy: 78, activeDays: 4, badges: 4, streak: 15, level: 61, rank: 2, weekScore: 88 },
      { name: "jana", answered: 0, accuracy: 0, activeDays: 0, badges: 0, streak: 0, level: 1, rank: 4, weekScore: 0 },
    ], "2026-12-12", "2026-12-17");
    expect(script).toContain("بطلة الأسبوع في المركز الأول: Reem");
    expect(script.indexOf("Reem")).toBeLessThan(script.indexOf("حازم"));
    expect(script.indexOf("حازم")).toBeLessThan(script.indexOf("حذيفة"));
    expect(script).toContain("البطلة Reem، نتيجتها 93 من مئة. أجابت عن 932 سؤال");
    expect(script).toContain("سلسلة مذاكرتها");
    expect(script).toContain("أحسنتِ يا Reem");
    expect(script).not.toContain("البطل Reem");
    expect(script).toContain("jana: لم تبدأ هذا الأسبوع بعد، وما زالت الفرصة أمامها لتلمع");
  });
});

describe("family live + simulator + voice chunks", () => {
  it("standings sort by finished, score, then speed; winner needs 2 finished", () => {
    const players = [
      { name: "بابا", role: "بابا", score: 7, total: 8, seconds: 90, finished: true },
      { name: "حازم", role: "أخ", score: 7, total: 8, seconds: 60, finished: true },
      { name: "ماما", role: "ماما", score: 0, total: 8, seconds: 0, finished: false },
    ];
    expect(familyStandings(players)[0].name).toBe("حازم");
    expect(familyWinner(players)).toBe("حازم");
    expect(familyWinner(players.slice(0, 1))).toBeNull();
  });
  it("room codes are 6 unambiguous chars", () => {
    const code = familyRoomCode(() => 0.5);
    expect(code).toHaveLength(6);
    expect(code).not.toMatch(/[01OIL]/);
  });
  it("simulator grades", () => {
    expect(simulatorGrade(95).label).toBe("ممتاز");
    expect(simulatorGrade(40).label).toBe("محتاج مراجعة");
  });
  it("speech chunks respect the TTS cap", () => {
    const long = "جملة طويلة للتجربة. ".repeat(60);
    const chunks = speechChunks(long);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(220);
    expect(speechChunks("")).toEqual([]);
  });
});

describe("new badge registry", () => {
  it("all ten wow features are new on launch day and gone after two weeks", () => {
    const ids = ["voice-buddy", "exam-simulator", "adventure", "family-live", "virtual-lab",
      "smart-bank", "treasure-map", "mini-tutor", "bedtime-story", "honor-voice"];
    for (const id of ids) {
      expect(isFeatureNew(id, new Date(2026, 11, 9))).toBe(true);
      expect(isFeatureNew(id, new Date(2026, 11, 24))).toBe(false);
    }
  });
});
