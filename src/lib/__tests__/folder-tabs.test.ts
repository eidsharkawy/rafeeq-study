import { describe, expect, it } from "vitest";
import {
  DEFAULT_CARDS_BATCH,
  computeAvailableFolderTabs,
  getAdjacentSummaryTabs,
  getSummaryTabOrder,
  nextVisibleCount,
  resolveInitialFolderTab,
} from "../folder-tabs-core";

describe("computeAvailableFolderTabs", () => {
  const empty = {
    isUnit: false,
    hasChildren: false,
    hasWords: false,
    hasCards: false,
    hasQuestions: false,
    hasPages: false,
    hasMedia: false,
    isScienceLeaf: false,
    canManageMedia: false,
    canAddSources: false,
    canUploadLectures: false,
    sourcesCount: 0,
  };

  it("shows all four tabs for a full unit when sources/lectures are accessible", () => {
    expect(
      computeAvailableFolderTabs({
        ...empty,
        isUnit: true,
        hasCards: true,
        hasQuestions: true,
        hasPages: true,
        sourcesCount: 1,
      })
    ).toEqual(["study", "practice", "cards", "sources"]);
  });

  it("hides sources for a student without permissions or existing sources", () => {
    expect(
      computeAvailableFolderTabs({
        ...empty,
        isUnit: true,
        hasWords: true,
        hasCards: true,
        hasQuestions: true,
      })
    ).toEqual(["study", "practice", "cards"]);
  });

  it("returns empty tabs for a pure subject container folder with no unit summary", () => {
    expect(
      computeAvailableFolderTabs({
        ...empty,
        hasChildren: true,
      })
    ).toEqual([]);
  });

  it("shows study and sources for an empty unit where a parent can add sources or media", () => {
    expect(
      computeAvailableFolderTabs({
        ...empty,
        isUnit: true,
        isScienceLeaf: true,
        canManageMedia: true,
        canAddSources: true,
      })
    ).toEqual(["study", "sources"]);
  });
});

describe("resolveInitialFolderTab", () => {
  const all = ["study", "practice", "cards", "sources"] as const;

  it("prefers study by default, or honors URL intents (?add=1, ?tab=..., ?pages=...)", () => {
    expect(resolveInitialFolderTab([...all])).toBe("study");
    expect(resolveInitialFolderTab([...all], { addParam: true })).toBe("sources");
    expect(resolveInitialFolderTab([...all], { tabParam: "cards" })).toBe("cards");
    expect(resolveInitialFolderTab([...all], { hasPagesParam: true })).toBe("practice");
    expect(resolveInitialFolderTab([...all], { addParam: true, hasPagesParam: true })).toBe("sources");
  });

  it("falls back safely when preferred tab is unavailable or list is empty", () => {
    expect(resolveInitialFolderTab(["practice", "cards"])).toBe("practice");
    expect(resolveInitialFolderTab(["cards"], { tabParam: "sources" })).toBe("cards");
    expect(resolveInitialFolderTab([])).toBeNull();
  });
});

describe("summary tab order & adjacent navigation", () => {
  it("builds 6-tab order with vocab and mistakes", () => {
    const order = getSummaryTabOrder({ hasVocab: true, hasMistakes: true });
    expect(order).toEqual([
      "sum-idea",
      "sum-vocab",
      "sum-rules",
      "sum-examples",
      "sum-mistakes",
      "sum-check",
    ]);

    expect(getAdjacentSummaryTabs(order, "sum-idea")).toEqual({
      index: 0,
      total: 6,
      prev: null,
      next: "sum-vocab",
    });
    expect(getAdjacentSummaryTabs(order, "sum-examples")).toEqual({
      index: 3,
      total: 6,
      prev: "sum-rules",
      next: "sum-mistakes",
    });
    expect(getAdjacentSummaryTabs(order, "sum-check")).toEqual({
      index: 5,
      total: 6,
      prev: "sum-mistakes",
      next: null,
    });
  });

  it("omits optional vocab and mistakes sections when empty", () => {
    const order = getSummaryTabOrder({ hasVocab: false, hasMistakes: false });
    expect(order).toEqual(["sum-idea", "sum-rules", "sum-examples", "sum-check"]);
    expect(getAdjacentSummaryTabs(order, "sum-idea")).toEqual({
      index: 0,
      total: 4,
      prev: null,
      next: "sum-rules",
    });
  });
});

describe("nextVisibleCount", () => {
  it("advances by batch size and clamps at total", () => {
    expect(DEFAULT_CARDS_BATCH).toBe(12);
    expect(nextVisibleCount(12, 86)).toBe(24);
    expect(nextVisibleCount(80, 86)).toBe(86);
    expect(nextVisibleCount(0, 0)).toBe(0);
  });
});
