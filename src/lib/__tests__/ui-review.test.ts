import { describe, expect, it } from "vitest";
import {
  FEATURE_CATALOG,
  featureForPathname,
  normalizeSearchText,
  searchFeatures,
} from "../feature-catalog";
import { resolveUiDensity, visibleTaskLimit } from "../kids-mode";
import { shouldShowTour, tourSteps, TOUR_VERSION } from "../guided-tour";
import { buildParentSummary, type SummaryDashboard, type SummaryInsight } from "../parent-summary";

describe("feature catalog + «اكتشف» search", () => {
  it("catalog ids and hrefs are unique and every entry is searchable", () => {
    const ids = FEATURE_CATALOG.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(FEATURE_CATALOG.length).toBeGreaterThanOrEqual(45);
    for (const f of FEATURE_CATALOG) {
      expect(f.title.length).toBeGreaterThan(2);
      expect(f.href.startsWith("/")).toBe(true);
    }
  });

  it("finds features by name with Arabic spelling variants", () => {
    expect(searchFeatures("جدول الضرب")[0]?.id).toBe("times-tables");
    expect(searchFeatures("مراجعه اليوم")[0]?.id).toBe("daily-review");
    expect(searchFeatures("انجليزي").map((f) => f.id)).toContain("weak-words");
    expect(searchFeatures("قصص").map((f) => f.id)).toContain("stories");
    expect(searchFeatures("امتحان").map((f) => f.id)).toContain("exam-tomorrow");
    expect(normalizeSearchText("الإملاء")).toBe("الاملاء");
  });

  it("simple density lists core features only, but search reaches everything", () => {
    const listed = searchFeatures("", { audience: "kid", simple: true });
    expect(listed.length).toBeGreaterThan(5);
    expect(listed.every((f) => f.core)).toBe(true);
    expect(listed.map((f) => f.id)).not.toContain("virtual-lab");
    expect(searchFeatures("معمل", { audience: "kid", simple: true })[0]?.id).toBe("virtual-lab");
  });

  it("parent features stay out of the kid audience", () => {
    expect(searchFeatures("ملخص", { audience: "kid" })).toEqual([]);
    expect(searchFeatures("ملخص", { audience: "all" })[0]?.id).toBe("parent-summary");
    // KG world is listed for KG students only, never for older students.
    expect(searchFeatures("kg", { audience: "kid" }).map((f) => f.id)).not.toContain("kg");
    expect(searchFeatures("", { audience: "kid" }).map((f) => f.id)).not.toContain("kg");
    expect(searchFeatures("kg", { audience: "kid", isKg: true }).map((f) => f.id)).toContain("kg");
  });

  it("maps pathnames to features for seen-marking", () => {
    expect(featureForPathname("/discover")).toBeNull();
    expect(featureForPathname("/times-tables")?.id).toBe("times-tables");
    expect(featureForPathname("/stories/abc")?.id).toBe("stories");
    expect(featureForPathname("/parent")?.id).toBe("parent-summary");
  });
});

describe("simple / full density by age", () => {
  it("young grades get simple, older get full, override wins", () => {
    expect(resolveUiDensity("الصف الرابع الابتدائي")).toBe("simple");
    expect(resolveUiDensity("KG2")).toBe("simple");
    expect(resolveUiDensity("الصف الثاني الإعدادي")).toBe("full");
    expect(resolveUiDensity("الصف الثاني الإعدادي", "kids")).toBe("simple");
    expect(resolveUiDensity("الصف الرابع الابتدائي", "standard")).toBe("full");
    expect(visibleTaskLimit("simple")).toBeLessThan(visibleTaskLimit("full"));
  });
});

describe("guided tour", () => {
  it("shows once per version, skippable, never on login/exams", () => {
    expect(shouldShowTour({ audience: "kid", seenVersion: null, pathname: "/", ready: true })).toBe(true);
    expect(shouldShowTour({ audience: "kid", seenVersion: TOUR_VERSION, pathname: "/", ready: true })).toBe(false);
    expect(shouldShowTour({ audience: "kid", seenVersion: "old", pathname: "/", ready: true })).toBe(true);
    expect(shouldShowTour({ audience: "kid", seenVersion: null, pathname: "/login", ready: true })).toBe(false);
    expect(shouldShowTour({ audience: "kid", seenVersion: null, pathname: "/exam/1", ready: true })).toBe(false);
    expect(shouldShowTour({ audience: "kid", seenVersion: null, pathname: "/parent", ready: true })).toBe(false);
    expect(shouldShowTour({ audience: "parent", seenVersion: null, pathname: "/parent", ready: true })).toBe(true);
    expect(shouldShowTour({ audience: "parent", seenVersion: null, pathname: "/", ready: true })).toBe(false);
    expect(tourSteps("kid").length).toBeLessThanOrEqual(5);
    expect(tourSteps("parent").length).toBeLessThanOrEqual(3);
  });
});

const dashboard: SummaryDashboard = {
  child: { id: "c1", name: "حازم", avatar: "🦁", gradeLevel: "الصف الثاني الإعدادي" },
  activity: {
    sessions: 9,
    minutes: 120,
    activeDays: 5,
    accuracy: 78,
    xp: 450,
    daily: [
      { day: "2026-12-09", sessions: 2, xp: 80 },
      { day: "2026-12-10", sessions: 3, xp: 140 },
    ],
  },
  weakSubjects: [{ name: "العلوم", accuracy: 52, questions: 40 }],
  weakUnits: [{ unit: "الوحدة الأولى", subject: "العلوم", accuracy: 48 }],
  weakWords: [{ word: "environment", meaning: "بيئة", wrong: 4 }],
  weakWordsTotal: 12,
  dueWords: 6,
  reviewOutlook: { dueToday: 6, dueTomorrow: 3, dueThisWeek: 15 },
  focus: { total: 18 },
};

describe("parent «ملخص اليوم»", () => {
  it("answers today / weak / needs-me from existing payloads", () => {
    const insight: SummaryInsight = {
      id: "c1",
      inactivity: { missedStudyDays: 0, alert: false, lastActiveDay: "2026-12-10" },
      rewards: [{ id: "r1", title: "فسحة الجمعة", status: "achieved", pct: 100 }],
      mistakesOpen: 7,
    };
    const s = buildParentSummary(dashboard, insight, "2026-12-10");
    expect(s.today.active).toBe(true);
    expect(s.today.sessions).toBe(3);
    expect(s.today.xp).toBe(140);
    expect(s.weak.headline).toContain("العلوم");
    expect(s.actions[0].id).toBe("reward-r1");
    expect(s.actions.map((a) => a.id)).toContain("focus-review");
    expect(s.actions.map((a) => a.id)).toContain("mistakes");
  });

  it("inactive child surfaces an urgent action; quiet day says all-good", () => {
    const insight: SummaryInsight = {
      id: "c1",
      inactivity: { missedStudyDays: 4, alert: true, lastActiveDay: "2026-12-05" },
      rewards: [],
      mistakesOpen: 0,
    };
    const s = buildParentSummary(
      { ...dashboard, activity: { ...dashboard.activity, daily: [] }, focus: { total: 0 } },
      insight,
      "2026-12-10"
    );
    expect(s.today.active).toBe(false);
    expect(s.actions[0].id).toBe("inactivity");
    expect(s.actions[0].urgent).toBe(true);

    const calm = buildParentSummary(
      { ...dashboard, weakSubjects: [], weakWords: [], weakWordsTotal: 0, focus: { total: 0 } },
      { ...insight, inactivity: { missedStudyDays: 0, alert: false, lastActiveDay: "2026-12-10" } },
      "2026-12-10"
    );
    expect(calm.actions).toHaveLength(1);
    expect(calm.actions[0].id).toBe("all-good");
    expect(calm.weak.headline).toContain("برافو");
  });
});
