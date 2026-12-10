import { describe, expect, it } from "vitest";
import { isParentTab, parentNavGroups } from "../parent-nav";

const keys = (flags: Parameters<typeof parentNavGroups>[0]) =>
  parentNavGroups(flags).flatMap((g) => g.items.map((i) => i.key));

describe("parent dashboard navigation", () => {
  it("shows every section exactly once for the owner with all features on", () => {
    const all = keys({ studyPlanEnabled: true, parentQuizzesEnabled: true, isOwner: true });
    expect(all).toEqual([
      "summary",
      "folders",
      "ai",
      "report",
      "weekly",
      "homework",
      "plan",
      "quizzes",
      "children",
      "settings",
      "reports",
      "admin",
    ]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("hides conditional and owner-only sections when their flags are off", () => {
    expect(keys({ studyPlanEnabled: false, parentQuizzesEnabled: false, isOwner: false })).toEqual([
      "summary",
      "folders",
      "ai",
      "report",
      "weekly",
      "homework",
      "children",
      "settings",
    ]);
    expect(keys({ studyPlanEnabled: true, parentQuizzesEnabled: false, isOwner: false })).toContain("plan");
    expect(keys({ studyPlanEnabled: false, parentQuizzesEnabled: true, isOwner: true })).toEqual(
      expect.arrayContaining(["quizzes", "reports", "admin"])
    );
  });

  it("keeps groups non-empty and labelled", () => {
    for (const flags of [
      { studyPlanEnabled: true, parentQuizzesEnabled: true, isOwner: true },
      { studyPlanEnabled: false, parentQuizzesEnabled: false, isOwner: false },
    ]) {
      const groups = parentNavGroups(flags);
      expect(groups.map((g) => g.title)).toEqual([
        "الملخص",
        "المحتوى",
        "المتابعة والتقارير",
        "الواجبات والجدول",
        "الإدارة",
      ]);
      for (const g of groups) expect(g.items.length).toBeGreaterThan(0);
    }
  });

  it("validates ?tab= values against the known sections", () => {
    expect(isParentTab("plan")).toBe(true);
    expect(isParentTab("folders")).toBe(true);
    expect(isParentTab("bogus")).toBe(false);
    expect(isParentTab(null)).toBe(false);
    expect(isParentTab(undefined)).toBe(false);
  });
});
