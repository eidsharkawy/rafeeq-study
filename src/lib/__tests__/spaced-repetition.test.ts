import { describe, expect, it } from "vitest";
import {
  SPACED_INTERVAL_DAYS,
  TIMES_REVIEW_DAYS,
  WORD_BOX_INTERVAL_DAYS,
  nextIntervalDays,
  scheduleTimesFact,
  scheduleWord,
} from "../spaced-repetition";
import { REVIEW_DAYS } from "../times-content";

describe("unified spaced-repetition ladder", () => {
  it("is 1 / 3 / 7 days, then extends until it sticks", () => {
    expect([...SPACED_INTERVAL_DAYS]).toEqual([1, 3, 7, 14, 30, 60, 120]);
    expect([...WORD_BOX_INTERVAL_DAYS]).toEqual([1, 3, 7, 14, 30, 60]);
    expect([...TIMES_REVIEW_DAYS]).toEqual([1, 3, 7, 14, 30]);
    // times-content mirrors the same ladder for the browser bundle.
    expect([...REVIEW_DAYS]).toEqual([...TIMES_REVIEW_DAYS]);
  });

  it("questions/cards: wrong -> tomorrow, correct -> 3 days, correct again -> a week", () => {
    let interval = nextIntervalDays(0, false);
    expect(interval).toBe(1);
    interval = nextIntervalDays(interval, true);
    expect(interval).toBe(3);
    interval = nextIntervalDays(interval, true);
    expect(interval).toBe(7);
    interval = nextIntervalDays(interval, true);
    expect(interval).toBe(14);
  });

  it("questions/cards: wrong after progress restarts the schedule", () => {
    expect(nextIntervalDays(30, false)).toBe(1);
    expect(nextIntervalDays(1, true)).toBe(3);
  });

  it("questions/cards: legacy SM-2 intervals climb to the next rung, capped at 120", () => {
    expect(nextIntervalDays(8, true)).toBe(14);
    expect(nextIntervalDays(21, true)).toBe(30);
    expect(nextIntervalDays(120, true)).toBe(120);
    expect(nextIntervalDays(0, true)).toBe(3);
  });

  it("words: wrong -> tomorrow, correct -> 3 days, correct again -> a week", () => {
    const wrong = scheduleWord(1, false, true);
    expect(wrong).toEqual({ mastery: 0, intervalDays: 1 });
    const first = scheduleWord(wrong.mastery, true, true);
    expect(first).toEqual({ mastery: 1, intervalDays: 3 });
    const second = scheduleWord(first.mastery, true, true);
    expect(second).toEqual({ mastery: 2, intervalDays: 7 });
    expect(scheduleWord(second.mastery, true, true)).toEqual({ mastery: 3, intervalDays: 14 });
  });

  it("words: wrong after progress drops boxes and comes back tomorrow", () => {
    expect(scheduleWord(4, false, true)).toEqual({ mastery: 2, intervalDays: 1 });
    expect(scheduleWord(4, false, false)).toEqual({ mastery: 3, intervalDays: 1 });
    expect(scheduleWord(0, false, true)).toEqual({ mastery: 0, intervalDays: 1 });
  });

  it("words: cramming before the due date does not promote, focus review does", () => {
    expect(scheduleWord(2, true, false)).toEqual({ mastery: 2, intervalDays: null });
    expect(scheduleWord(2, true, false, true)).toEqual({ mastery: 3, intervalDays: 14 });
    expect(scheduleWord(5, true, true)).toEqual({ mastery: 5, intervalDays: 60 });
  });

  it("times facts: wrong -> tomorrow, correct -> 3 days, correct again -> a week, then 14/30 and clear", () => {
    expect(scheduleTimesFact(0, false, false)).toEqual({ stage: 1, intervalDays: 1, cleared: false });
    expect(scheduleTimesFact(1, true, true)).toEqual({ stage: 2, intervalDays: 3, cleared: false });
    expect(scheduleTimesFact(2, true, true)).toEqual({ stage: 3, intervalDays: 7, cleared: false });
    expect(scheduleTimesFact(3, true, true)).toEqual({ stage: 4, intervalDays: 14, cleared: false });
    expect(scheduleTimesFact(4, true, true)).toEqual({ stage: 5, intervalDays: 30, cleared: false });
    expect(scheduleTimesFact(5, true, true)).toEqual({ stage: 0, intervalDays: null, cleared: true });
  });

  it("times facts: wrong after progress restarts at stage 1 / tomorrow", () => {
    expect(scheduleTimesFact(4, false, true)).toEqual({ stage: 1, intervalDays: 1, cleared: false });
  });

  it("times facts: correct outside a due review does not advance, focus review does", () => {
    expect(scheduleTimesFact(2, true, false)).toEqual({ stage: 2, intervalDays: null, cleared: false });
    expect(scheduleTimesFact(2, true, false, true)).toEqual({ stage: 3, intervalDays: 7, cleared: false });
    expect(scheduleTimesFact(0, true, true)).toEqual({ stage: 0, intervalDays: null, cleared: false });
  });
});
