import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-weekly-report-print-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { dayKey } from "../dates";
import { ensureEightIdeasSchema } from "../eight-ideas";
import {
  buildOnePageReport,
  PRINT_MISTAKES_MAX,
  PRINT_SUBJECTS_MAX,
  type WeeklyReportLike,
} from "../weekly-report-print-core";
import {
  getOnePageReportForChild,
  getOnePageReportsForParent,
} from "../weekly-report-print";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

function fakeReport(): WeeklyReportLike {
  return {
    child: { id: "c1", name: "حازم", avatar: "🦁", gradeLevel: "الصف الثاني الإعدادي" },
    week: { from: "2026-12-12", to: "2026-12-17", label: "من السبت إلى الخميس", isCurrent: false },
    totals: {
      minutes: 120,
      sessions: 10,
      activeDays: 5,
      accuracy: 80,
      previousMinutes: 90,
      previousAccuracy: 75,
    },
    daily: [],
    subjects: Array.from({ length: 9 }, (_, i) => ({
      key: `s${i}`,
      name: `مادة ${i}`,
      minutes: 10 + i,
      sessions: 2,
      accuracy: i === 8 ? null : 50 + i * 5,
      activeDays: 2,
    })),
    weakestUnits: Array.from({ length: 5 }, (_, i) => ({
      unit: `وحدة ${i}`,
      subject: "علوم",
      accuracy: 40 + i,
      questions: 10,
    })),
    mastered: { words: 7, cards: 3, timesTables: [6] },
    recommendedReview: Array.from({ length: 6 }, (_, i) => ({ text: `مراجعة ${i}` })),
    digest: "ملخص",
  };
}

describe("one-page model core (caps keep it to one page)", () => {
  it("caps lists, weakest subjects first, deltas computed, text clipped", () => {
    const mistakes = Array.from({ length: 8 }, (_, i) => ({
      subject: "رياضيات",
      prompt: "س".repeat(200),
      correctAnswer: "٤٢",
      wrongCount: i,
    }));
    const page = buildOnePageReport(fakeReport(), mistakes);
    expect(page.subjects).toHaveLength(PRINT_SUBJECTS_MAX);
    expect(page.subjects[0].accuracy).toBe(50); // weakest first
    expect(page.weakestSubjects[0]).toEqual({ name: "مادة 0", accuracy: 50 });
    expect(page.weakestUnits).toHaveLength(3);
    expect(page.mistakes).toHaveLength(PRINT_MISTAKES_MAX);
    expect(page.mistakes[0].wrongCount).toBe(7); // most-wrong first
    expect(page.mistakes[0].prompt.length).toBeLessThanOrEqual(110);
    expect(page.review).toHaveLength(3);
    expect(page.totals.minutesDelta).toBe(30);
    expect(page.totals.accuracyDelta).toBe(5);
    expect(page.fileName).toContain("حازم");
  });

  it("null accuracy stays null (no invented numbers)", () => {
    const r = fakeReport();
    r.totals.accuracy = null;
    expect(buildOnePageReport(r, []).totals.accuracyDelta).toBeNull();
  });
});

describe("one-page report server (temp DB, ownership)", () => {
  it("progress + weakest + open mistakes for own child only", () => {
    const db = getDb();
    ensureEightIdeasSchema();
    const now = new Date().toISOString();
    const kid = db.prepare(
      "INSERT INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, '🦁', '#E05A2B', ?, ?)"
    );
    kid.run("wr-mine", "parent-wr", "حازم", "الصف الثاني الإعدادي", 1, now);
    kid.run("wr-theirs", "parent-wr-other", "غريب", "الصف الرابع الابتدائي", 1, now);

    // Subject folder + a weak session today + an open mistake on it.
    db.prepare(
      `INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at)
       VALUES ('wr-science', NULL, 'wr-mine', 'العلوم', 'subject', 'science', ?)`
    ).run(now);
    db.prepare(
      `INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at)
       VALUES ('wr-unit', 'wr-science', 'wr-mine', 'وحدة الطاقة', 'unit', 'science', ?)`
    ).run(now);
    const todayIso = new Date(`${dayKey()}T10:00:00+03:00`).toISOString();
    db.prepare(
      "INSERT INTO practice_sessions (id, folder_id, child_id, mode, score, total, stars_earned, duration_sec, created_at) VALUES ('wr-s1', 'wr-unit', 'wr-mine', 'quiz', 2, 10, 0, 1800, ?)"
    ).run(todayIso);
    db.prepare(
      `INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, created_at)
       VALUES ('wr-q1', 'wr-unit', 'mcq', 'ما وحدة قياس الطاقة؟', '[]', 'الجول', ?)`
    ).run(now);
    db.prepare(
      `INSERT INTO mistake_notebook (child_id, question_id, folder_id, status, wrong_count, correct_streak, updated_at)
       VALUES ('wr-mine', 'wr-q1', 'wr-unit', 'open', 3, 0, ?)`
    ).run(now);

    const page = getOnePageReportForChild("parent-wr", "wr-mine", "current")!;
    expect(page.child.name).toBe("حازم");
    expect(page.totals.minutes).toBe(30);
    expect(page.totals.accuracy).toBe(20);
    expect(page.weakestSubjects[0]).toEqual({ name: "العلوم", accuracy: 20 });
    expect(page.mistakes).toHaveLength(1);
    expect(page.mistakes[0]).toMatchObject({ subject: "العلوم", correctAnswer: "الجول", wrongCount: 3 });
    expect(page.digest).toContain("حازم");

    // Cross-family: no report, and "all" contains only own children.
    expect(getOnePageReportForChild("parent-wr-other", "wr-mine", "current")).toBeNull();
    expect(getOnePageReportsForParent("parent-wr", "current").map((r) => r.child.id)).toEqual(["wr-mine"]);
    expect(getOnePageReportsForParent("parent-nobody", "current")).toEqual([]);
  });
});
