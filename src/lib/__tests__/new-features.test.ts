import { describe, expect, it } from "vitest";
import { isFeatureNew, NEW_BADGE_DAYS, NEW_FEATURES } from "../new-features";

const at = (iso: string) => new Date(`${iso}T12:00:00`);

describe("isFeatureNew «جديد» badge window", () => {
  it("shows on launch day for every registered feature", () => {
    for (const [id, launch] of Object.entries(NEW_FEATURES)) {
      expect(isFeatureNew(id, at(launch))).toBe(true);
    }
    expect(isFeatureNew("cat-mouse-chase", at("2026-12-10"))).toBe(true);
    expect(isFeatureNew("cat-mouse-chase", at("2026-12-24"))).toBe(true);
    expect(isFeatureNew("cat-mouse-chase", at("2026-12-25"))).toBe(false);
  });

  it("still shows on 2026-12-23 (launch + 14 days, last day)", () => {
    expect(NEW_BADGE_DAYS).toBe(14);
    expect(isFeatureNew("assistant", at("2026-12-23"))).toBe(true);
    expect(isFeatureNew("store", new Date("2026-12-23T23:59:59"))).toBe(true);
    expect(isFeatureNew("girl-character", at("2026-12-23"))).toBe(true);
  });

  it("hides from 2026-12-24 onwards, automatically", () => {
    expect(isFeatureNew("assistant", new Date("2026-12-24T00:00:01"))).toBe(false);
    expect(isFeatureNew("schedule", at("2026-12-24"))).toBe(false);
    expect(isFeatureNew("duel", at("2027-01-09"))).toBe(false);
  });

  it("does not show before launch", () => {
    expect(isFeatureNew("assistant", at("2026-12-08"))).toBe(false);
  });

  it("never shows for unregistered features", () => {
    expect(isFeatureNew("not-a-feature", at("2026-12-09"))).toBe(false);
    expect(isFeatureNew("", at("2026-12-09"))).toBe(false);
  });

  it("registers all current new features", () => {
    expect(Object.keys(NEW_FEATURES).sort()).toEqual(
      [
        "assistant",
        "back-button",
        "battle",
        "cat-mouse-chase",
        "duel",
        "girl-character",
        "honor",
        "journey",
        "math-steps",
        "pronunciation",
        "schedule",
        "season",
        "store",
        "saturday-test",
        "arabic-reading",
        "daily-math",
        "bedtime-flashcards",
        "family-monthly-goal",
        "mastery-map",
        "board-questions",
        "smart-reminder",
        "word-sprint",
        "weekly-voice-summary",
        "paragraph-writing",
        "voice-buddy",
        "exam-simulator",
        "adventure",
        "family-live",
        "virtual-lab",
        "smart-bank",
        "treasure-map",
        "mini-tutor",
        "bedtime-story",
        "honor-voice",
        "exam-tomorrow",
        "stories",
        "challenge-plus",
        "month-compare",
        "perf-monitor",
        "auto-backup",
      ].sort(),
    );
    expect(Object.entries(NEW_FEATURES).every(([id, d]) => d === (id === "cat-mouse-chase" ? "2026-12-10" : "2026-12-09"))).toBe(true);
  });
});
