import { describe, expect, it } from "vitest";
import { createTtlCache, summarizePerfEvents, sanitizeRoute } from "../perf-core";
import {
  buildExamTomorrowPlan,
  buildMonthCompare,
  challengeUnlocked,
  monthBounds,
  pickChallengeQuestions,
  planTotalMinutes,
} from "../perf-ideas-core";
import { STORIES, getStory, scoreStoryAnswers } from "../stories-core";

describe("ttl cache", () => {
  it("serves until expiry and honours explicit invalidation", () => {
    let now = 1000;
    const cache = createTtlCache<string>(5000, () => now);
    cache.set("folders", "v1");
    expect(cache.get("folders")).toBe("v1");
    now += 6000;
    expect(cache.get("folders")).toBeUndefined();
    cache.set("folders", "v2");
    cache.invalidate("folders");
    expect(cache.get("folders")).toBeUndefined();
    cache.set("a", "1");
    cache.invalidate();
    expect(cache.size()).toBe(0);
  });
});

describe("perf summary", () => {
  it("flags repeated errors and lists slowest routes", () => {
    const events = [
      ...Array.from({ length: 3 }, (_, i) => ({
        kind: "error" as const, route: "/exam", ms: 0, message: "boom", created_at: `2026-12-0${i + 1}`,
      })),
      { kind: "slow" as const, route: "/parent", ms: 4000, message: "", created_at: "2026-12-02" },
      { kind: "slow" as const, route: "/parent", ms: 3000, message: "", created_at: "2026-12-03" },
    ];
    const s = summarizePerfEvents(events);
    expect(s.needsAttention).toBe(true);
    expect(s.topErrors[0].hits).toBe(3);
    expect(s.slowestRoutes[0]).toMatchObject({ route: "/parent", hits: 2, avgMs: 3500, worstMs: 4000 });
  });
  it("stays quiet when healthy and sanitizes routes", () => {
    expect(summarizePerfEvents([]).needsAttention).toBe(false);
    expect(sanitizeRoute("/exam?child=secret")).toBe("/exam");
  });
});

describe("exam tomorrow plan", () => {
  it("focuses weakest first, caps the night, ends with a mock", () => {
    const steps = buildExamTomorrowPlan([
      { kind: "unit", subject: "علوم", title: "وحدة الطاقة", weakness: 30, href: "/folder/1" },
      { kind: "mistake", subject: "رياضيات", title: "أخطاء الكسور", weakness: 25, href: "/mistakes" },
      { kind: "word", subject: "إنجليزي", title: "كلمات ضعيفة", weakness: 20, href: "/weak-words" },
      { kind: "unit", subject: "عربي", title: "النحو", weakness: 10, href: "/folder/2" },
      { kind: "unit", subject: "دراسات", title: "الخرائط", weakness: 5, href: "/folder/3" },
    ]);
    expect(steps[0].title).toBe("وحدة الطاقة");
    expect(steps[steps.length - 1].kind).toBe("mock");
    expect(planTotalMinutes(steps)).toBeLessThanOrEqual(65);
  });
  it("never invents work without weak evidence", () => {
    const steps = buildExamTomorrowPlan([], "علوم");
    expect(steps).toHaveLength(1);
    expect(steps[0].detail).toContain("علوم");
  });
});

describe("month compare", () => {
  it("computes honest change and null baseline", () => {
    const rows = buildMonthCompare(
      { xp: 300, attempts: 100, correct: 80, sessions: 10, activeDays: 12 },
      { xp: 200, attempts: 100, correct: 60, sessions: 0, activeDays: 10 }
    );
    expect(rows.find((r) => r.key === "xp")?.changePct).toBe(50);
    expect(rows.find((r) => r.key === "accuracy")).toMatchObject({ current: 80, previous: 60 });
    expect(rows.find((r) => r.key === "sessions")?.changePct).toBeNull();
  });
  it("month bounds cross the year correctly", () => {
    expect(monthBounds("2027-01-15")).toEqual({
      currentFrom: "2027-01-01", previousFrom: "2026-12-01", previousTo: "2027-01-01",
    });
  });
});

describe("challenge-plus", () => {
  it("picks hardest first without repeats and gates on mastery", () => {
    const picked = pickChallengeQuestions([
      { id: "a", difficulty: 1, correctBefore: 5, folderName: "x" },
      { id: "b", difficulty: 3, correctBefore: 0, folderName: "x" },
      { id: "b", difficulty: 3, correctBefore: 0, folderName: "x" },
      { id: "c", difficulty: 2, correctBefore: 2, folderName: "x" },
    ], 2);
    expect(picked.map((p) => p.id)).toEqual(["b", "c"]);
    expect(challengeUnlocked(10, 0)).toBe(true);
    expect(challengeUnlocked(0, 29)).toBe(false);
  });
});

describe("stories library", () => {
  it("has Arabic and English originals with valid questions", () => {
    expect(STORIES.filter((s) => s.lang === "ar").length).toBeGreaterThanOrEqual(5);
    expect(STORIES.filter((s) => s.lang === "en").length).toBeGreaterThanOrEqual(5);
    for (const s of STORIES) {
      expect(s.paragraphs.length).toBeGreaterThanOrEqual(4);
      for (const q of s.questions) {
        expect(q.options.length).toBeGreaterThanOrEqual(3);
        expect(q.correctIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThan(q.options.length);
      }
    }
    const story = getStory(STORIES[0].id)!;
    const perfect = story.questions.map((q) => q.correctIndex);
    expect(scoreStoryAnswers(story, perfect)).toEqual({ correct: story.questions.length, total: story.questions.length });
  });
});
