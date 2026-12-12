import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file. getDb() is lazy, so setting the
// path here (before any times-tables call) is enough.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-times-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import {
  gradeAnswers,
  getDueFacts,
  recordAnswers,
  getTimesFocus,
  getTimesState,
  resetTimesProgress,
  setTimesFocus,
} from "../times-tables";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

const CHILD = "child-times-1";

function seedChild() {
  getDb()
    .prepare(
      "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, ?, ?, ?, ?)"
    )
    .run(CHILD, "parent-owner", "اختبار", "الصف الرابع الابتدائي", new Date().toISOString());
}

function seedProgress() {
  seedChild();
  const d = getDb();
  // Touch the times schema first.
  getTimesFocus(CHILD);
  const now = new Date().toISOString();
  for (const n of [2, 3]) {
    d.prepare(
      "INSERT OR REPLACE INTO tt_progress (child_id, table_n, steps_done, mastered, best_accuracy, best_avg_ms, mastered_at, updated_at) VALUES (?, ?, 4, 1, 1, 2000, ?, ?)"
    ).run(CHILD, n, now, now);
    d.prepare(
      "INSERT OR REPLACE INTO tt_facts (child_id, a, b, attempts, wrong, review_stage, next_review_at, last_seen_at) VALUES (?, ?, 2, 3, 1, 1, ?, ?)"
    ).run(CHILD, n, "2000-01-01T00:00:00.000Z", now);
    d.prepare(
      "INSERT INTO tt_tests (child_id, kind, table_n, total, correct, avg_ms, passed, created_at) VALUES (?, 'table', ?, 12, 12, 2000, 1, ?)"
    ).run(CHILD, n, now);
  }
  d.prepare(
    "INSERT INTO tt_tests (child_id, kind, table_n, total, correct, avg_ms, passed, created_at) VALUES (?, 'final', 0, 36, 36, 2000, 1, ?)"
  ).run(CHILD, now);
  d.prepare("INSERT INTO tt_certificates (child_id, earned_at) VALUES (?, ?)").run(CHILD, now);
  d.prepare(
    "INSERT INTO child_rewards (child_id, kind, code, day, earned_at) VALUES (?, 'badge', 'times_master', '', ?)"
  ).run(CHILD, now);
  d.prepare("INSERT INTO tt_speed (child_id, score, attempted, created_at) VALUES (?, 20, 25, ?)").run(
    CHILD,
    now
  );
}

function count(table: string, where = "", params: Array<string | number> = []) {
  const row = getDb()
    .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE child_id = ? ${where}`)
    .get(CHILD, ...params) as { n: number };
  return Number(row.n || 0);
}

beforeEach(() => {
  const d = getDb();
  getTimesFocus(CHILD);
  for (const t of ["tt_progress", "tt_facts", "tt_tests", "tt_speed", "tt_certificates", "tt_focus"]) {
    d.prepare(`DELETE FROM ${t} WHERE child_id = ?`).run(CHILD);
  }
  d.prepare("DELETE FROM child_rewards WHERE child_id = ?").run(CHILD);
});

describe("times focus (parent picks all tables or one table)", () => {
  it("defaults to all tables (0)", () => {
    expect(getTimesFocus(CHILD)).toBe(0);
  });

  it("stores and returns one table, and clears back to all", () => {
    expect(setTimesFocus(CHILD, 5)).toEqual({ ok: true, focus: 5 });
    expect(getTimesFocus(CHILD)).toBe(5);
    expect(getTimesState(CHILD).focus).toBe(5);
    expect(setTimesFocus(CHILD, 0)).toEqual({ ok: true, focus: 0 });
    expect(getTimesFocus(CHILD)).toBe(0);
  });

  it("rejects tables outside 2..12 (and 0)", () => {
    expect(setTimesFocus(CHILD, 1).ok).toBe(false);
    expect(setTimesFocus(CHILD, 13).ok).toBe(false);
    expect(setTimesFocus(CHILD, 2.5).ok).toBe(false);
    expect(getTimesFocus(CHILD)).toBe(0);
  });

  it("review due facts follow the focus table", () => {
    seedProgress();
    expect(getDueFacts(CHILD).map((f) => f.a).sort()).toEqual([2, 3]);
    setTimesFocus(CHILD, 3);
    expect(getDueFacts(CHILD).map((f) => f.a)).toEqual([3]);
    expect(getTimesState(CHILD).reviewDue).toBe(1);
  });
});

describe("resetTimesProgress (parent reset)", () => {
  it("resetting one table keeps the other tables and the speed runs", () => {
    seedProgress();
    const r = resetTimesProgress(CHILD, 3);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.summary.scope).toBe(3);
    expect(r.summary.clearedTables).toBe(1);
    expect(r.summary.clearedFacts).toBe(1);
    expect(r.summary.clearedTests).toBe(1);
    expect(r.summary.clearedSpeedRuns).toBe(0);
    expect(r.summary.clearedFinal).toBe(true);
    expect(r.summary.clearedCertificate).toBe(true);
    // Table 2 untouched.
    expect(count("tt_progress", "AND table_n = 2")).toBe(1);
    expect(count("tt_progress", "AND table_n = 3")).toBe(0);
    expect(count("tt_facts", "AND a = 2")).toBe(1);
    expect(count("tt_facts", "AND a = 3")).toBe(0);
    expect(count("tt_tests", "AND kind = 'table' AND table_n = 2")).toBe(1);
    expect(count("tt_tests", "AND kind = 'final'")).toBe(0);
    expect(count("tt_certificates")).toBe(0);
    expect(count("child_rewards", "AND code = 'times_master'")).toBe(0);
    expect(count("tt_speed")).toBe(1);
    // Table 2 is still mastered, table 3 starts over (locked chain intact).
    const state = getTimesState(CHILD);
    expect(state.tables.find((t) => t.n === 2)?.mastered).toBe(true);
    expect(state.tables.find((t) => t.n === 3)?.mastered).toBe(false);
    expect(state.tables.find((t) => t.n === 3)?.stepsDone).toBe(0);
    expect(state.certificate.earned).toBe(false);
    expect(state.finalPassed).toBe(false);
  });

  it("resetting all tables wipes everything including speed runs and focus", () => {
    seedProgress();
    setTimesFocus(CHILD, 5);
    const r = resetTimesProgress(CHILD, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.summary.clearedTables).toBe(2);
    expect(r.summary.clearedFacts).toBe(2);
    expect(r.summary.clearedSpeedRuns).toBe(1);
    expect(r.summary.clearedFinal).toBe(true);
    expect(r.summary.clearedCertificate).toBe(true);
    expect(count("tt_progress")).toBe(0);
    expect(count("tt_facts")).toBe(0);
    expect(count("tt_tests")).toBe(0);
    expect(count("tt_speed")).toBe(0);
    expect(count("tt_certificates")).toBe(0);
    expect(getTimesFocus(CHILD)).toBe(0);
    const state = getTimesState(CHILD);
    expect(state.masteredCount).toBe(0);
    expect(state.speedBest).toBe(0);
  });

  it("rejects an invalid scope and changes nothing", () => {
    seedProgress();
    expect(resetTimesProgress(CHILD, 13).ok).toBe(false);
    expect(count("tt_progress")).toBe(2);
    expect(count("tt_certificates")).toBe(1);
  });

  it("resetting a table with no progress is a harmless no-op", () => {
    seedChild();
    const r = resetTimesProgress(CHILD, 7);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.summary.clearedTables).toBe(0);
    expect(r.summary.clearedFinal).toBe(false);
  });
});

describe("times spaced review ladder (1/3/7/14/30)", () => {
  const DAY = 24 * 60 * 60 * 1000;
  function factRow(a: number, b: number) {
    return getDb()
      .prepare("SELECT review_stage, next_review_at FROM tt_facts WHERE child_id = ? AND a = ? AND b = ?")
      .get(CHILD, a, b) as { review_stage: number; next_review_at: string };
  }
  function dueInDays(a: number, b: number) {
    return (Date.parse(factRow(a, b).next_review_at) - Date.now()) / DAY;
  }
  function makeDue(a: number, b: number) {
    getDb()
      .prepare("UPDATE tt_facts SET next_review_at = ? WHERE child_id = ? AND a = ? AND b = ?")
      .run(new Date(Date.now() - 60 * 1000).toISOString(), CHILD, a, b);
  }
  const answer = (a: number, b: number, correct: boolean, review: boolean) =>
    recordAnswers(CHILD, gradeAnswers([{ a, b, given: correct ? a * b : a * b + 1, ms: 2000 }], 1)!, { review });

  it("wrong -> tomorrow, correct -> 3 days, correct -> a week, then 14, 30, and clears", () => {
    seedChild();
    answer(7, 8, false, false);
    expect(factRow(7, 8).review_stage).toBe(1);
    expect(dueInDays(7, 8)).toBeGreaterThan(0.9);
    expect(dueInDays(7, 8)).toBeLessThan(1.1);

    for (const [stage, days] of [[2, 3], [3, 7], [4, 14], [5, 30]] as const) {
      makeDue(7, 8);
      answer(7, 8, true, true);
      expect(factRow(7, 8).review_stage).toBe(stage);
      expect(dueInDays(7, 8)).toBeGreaterThan(days - 0.1);
      expect(dueInDays(7, 8)).toBeLessThan(days + 0.1);
    }

    makeDue(7, 8);
    answer(7, 8, true, true);
    expect(factRow(7, 8).review_stage).toBe(0);
    expect(factRow(7, 8).next_review_at).toBe("");
  });

  it("wrong after progress restarts at stage 1 / tomorrow", () => {
    seedChild();
    answer(6, 7, false, false);
    makeDue(6, 7);
    answer(6, 7, true, true);
    makeDue(6, 7);
    answer(6, 7, true, true);
    expect(factRow(6, 7).review_stage).toBe(3);

    answer(6, 7, false, false);
    expect(factRow(6, 7).review_stage).toBe(1);
    expect(dueInDays(6, 7)).toBeGreaterThan(0.9);
    expect(dueInDays(6, 7)).toBeLessThan(1.1);
  });

  it("a correct answer outside a review does not advance the schedule", () => {
    seedChild();
    answer(9, 6, false, false);
    makeDue(9, 6);
    answer(9, 6, true, false);
    expect(factRow(9, 6).review_stage).toBe(1);
  });
});
