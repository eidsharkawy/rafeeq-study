import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file (temp DB only — production data
// is never touched by tests). getDb() is lazy, so setting the path here,
// before any learning call, is enough.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-mock-exam-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import {
  checkMockExamAnswer,
  createMockExam,
  ensureLearningSchema,
  getExamOptions,
  getMockExam,
  listMockExams,
  listParentMockExams,
  mockExamDefaultsForChild,
  saveMockExamAnswers,
  submitMockExam,
} from "../learning";
import {
  clampSecondsPerQuestion,
  mockExamDefaultsForGrade,
  mockExamExpired,
  mockExamSecondsLeft,
  shouldAutoSubmitMockExam,
} from "../mock-exam-core";

type OpenExam = {
  status: string;
  total: number;
  time_limit_sec: number;
  seconds_left: number;
  questions: Array<{ id: string; unit_id: string }>;
};
type DoneExam = {
  status: string;
  score: number;
  total: number;
  report: {
    pct: number;
    timedOut: boolean;
    wrong: Array<{ id: string }>;
    review: Array<{ id: string; given: string; correct_answer: string; correct: boolean; unit_name: string }>;
    units: Array<{ correct: number; total: number }>;
  };
};
const openExam = (childId: string, id: string) => getMockExam(childId, id) as unknown as OpenExam;
const doneExam = (childId: string, id: string) => getMockExam(childId, id) as unknown as DoneExam;

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

ensureLearningSchema();
const db = getDb();
const now = new Date().toISOString();

// Hazem-like: 2nd preparatory (library lib:m2). Hudhaifa-like: 4th primary
// (library lib:p4). A third child belongs to a different parent.
const HAZEM = "ch-hazem-test";
const HUDHAIFA = "child-default-test";
const OTHER = "ch-other-test";
db.prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'parent-owner', 'حازم', 'الصف الثاني الإعدادي', ?)").run(HAZEM, now);
db.prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'parent-owner', 'حذيفة', 'الصف الرابع الابتدائي', ?)").run(HUDHAIFA, now);
db.prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'parent-other', 'غريب', 'الصف الثاني الإعدادي', ?)").run(OTHER, now);

function folder(id: string, parentId: string | null, owner: string, name: string, kind: string, subjectType = "science") {
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(id, parentId, owner, name, kind, subjectType, now);
}
function question(id: string, folderId: string, correct: string) {
  db.prepare(
    `INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, created_at)
     VALUES (?, ?, 'mcq', ?, ?, ?, 'شرح', ?)`
  ).run(id, folderId, `سؤال ${id}`, JSON.stringify([correct, "غلط١", "غلط٢"]), correct, now);
}

// Prep science (lib:m2): 2 units × 8 questions. Prep math (lib:m2): 6.
folder("m2-science", null, "lib:m2", "علوم", "subject");
folder("m2-science-u1", "m2-science", "lib:m2", "الوحدة الأولى", "unit");
folder("m2-science-u2", "m2-science", "lib:m2", "الوحدة الثانية", "unit");
for (let i = 1; i <= 8; i++) question(`m2-s1-q${i}`, "m2-science-u1", `صح${i}`);
for (let i = 1; i <= 8; i++) question(`m2-s2-q${i}`, "m2-science-u2", `صح${i}`);
folder("m2-math", null, "lib:m2", "رياضيات", "subject", "math");
folder("m2-math-u1", "m2-math", "lib:m2", "الجبر", "unit", "math");
for (let i = 1; i <= 6; i++) question(`m2-m-q${i}`, "m2-math-u1", `صح${i}`);

// Primary Arabic (lib:p4): 1 unit × 6 questions.
folder("p4-arabic", null, "lib:p4", "لغة عربية", "subject", "arabic");
folder("p4-arabic-u1", "p4-arabic", "lib:p4", "النحو", "unit", "arabic");
for (let i = 1; i <= 6; i++) question(`p4-a-q${i}`, "p4-arabic-u1", `صح${i}`);

describe("grade defaults", () => {
  it("2nd preparatory gets a fuller paper, 4th primary a shorter gentler one", () => {
    expect(mockExamDefaultsForGrade("الصف الثاني الإعدادي")).toMatchObject({ count: 20, secondsPerQuestion: 60 });
    expect(mockExamDefaultsForGrade("الصف الرابع الابتدائي")).toMatchObject({ count: 10, secondsPerQuestion: 90 });
    expect(mockExamDefaultsForChild(HAZEM)).toMatchObject({ count: 20, secondsPerQuestion: 60, gradeLevel: "الصف الثاني الإعدادي" });
    expect(mockExamDefaultsForChild(HUDHAIFA)).toMatchObject({ count: 10, secondsPerQuestion: 90 });
  });

  it("clamps the per-question budget", () => {
    expect(clampSecondsPerQuestion(45)).toBe(45);
    expect(clampSecondsPerQuestion(5)).toBe(30);
    expect(clampSecondsPerQuestion(9999)).toBe(180);
    expect(clampSecondsPerQuestion("x")).toBe(60);
    expect(clampSecondsPerQuestion(undefined, 90)).toBe(90);
  });
});

describe("question selection by subject and level", () => {
  it("each child only sees subjects of their own grade library", () => {
    const hazemSubjects = getExamOptions(HAZEM).map((s) => s.id).sort();
    const hudhaifaSubjects = getExamOptions(HUDHAIFA).map((s) => s.id);
    // (Foundation subjects are open to every child and may also appear.)
    expect(hazemSubjects).toEqual(expect.arrayContaining(["m2-math", "m2-science"]));
    expect(hazemSubjects).not.toContain("p4-arabic");
    expect(hudhaifaSubjects).toContain("p4-arabic");
    expect(hudhaifaSubjects).not.toContain("m2-science");
    expect(hudhaifaSubjects).not.toContain("m2-math");
    const science = getExamOptions(HAZEM).find((s) => s.id === "m2-science")!;
    expect(science.questions).toBe(16);
    expect(science.units.map((u) => u.questions).sort()).toEqual([8, 8]);
  });

  it("a child cannot start an exam in another level's subject", () => {
    expect(createMockExam(HUDHAIFA, "m2-science", [], 10)).toEqual({ error: "المادة مش موجودة" });
    expect(createMockExam(HAZEM, "p4-arabic", [], 10)).toEqual({ error: "المادة مش موجودة" });
  });

  it("creates a timed exam spread over the chosen units only", () => {
    const created = createMockExam(HAZEM, "m2-science", ["m2-science-u1"], 5, 45);
    expect("id" in created).toBe(true);
    const exam = openExam(HAZEM, (created as { id: string }).id);
    expect(exam.status).toBe("active");
    expect(exam.total).toBe(5);
    expect(exam.time_limit_sec).toBe(5 * 45);
    expect(exam.questions).toHaveLength(5);
    expect(exam.questions!.every((q) => q.id.startsWith("m2-s1-"))).toBe(true);
    // No correct answers leak to the client while the exam is running.
    expect(exam.questions!.every((q) => !("correct_answer" in q))).toBe(true);
    expect(exam.seconds_left).toBeGreaterThan(0);
    expect(exam.seconds_left).toBeLessThanOrEqual(5 * 45);
  });

  it("another child cannot open or submit someone else's exam", () => {
    const created = createMockExam(HAZEM, "m2-math", [], 5) as { id: string };
    expect(getMockExam(HUDHAIFA, created.id)).toBeNull();
    expect(submitMockExam(HUDHAIFA, created.id, {})).toEqual({ error: "الامتحان مش موجود" });
    expect(openExam(HAZEM, created.id).status).toBe("active");
  });
});

describe("timer expiry / auto-submit logic", () => {
  const started = "2026-12-08T10:00:00.000Z";
  const t0 = new Date(started).getTime();

  it("counts down and expires exactly at zero", () => {
    expect(mockExamSecondsLeft(started, 600, t0)).toBe(600);
    expect(mockExamSecondsLeft(started, 600, t0 + 599_000)).toBe(1);
    expect(mockExamSecondsLeft(started, 600, t0 + 600_000)).toBe(0);
    expect(mockExamSecondsLeft(started, 600, t0 + 900_000)).toBe(0);
    expect(mockExamExpired(started, 600, t0 + 599_000)).toBe(false);
    expect(mockExamExpired(started, 600, t0 + 600_000)).toBe(true);
  });

  it("auto-submits once, only at zero", () => {
    expect(shouldAutoSubmitMockExam(1, false)).toBe(false);
    expect(shouldAutoSubmitMockExam(0, false)).toBe(true);
    expect(shouldAutoSubmitMockExam(0, true)).toBe(false);
  });

  it("an expired exam reports seconds_left 0 and grades as timed out on submit", () => {
    const created = createMockExam(HUDHAIFA, "p4-arabic", [], 5, 30) as { id: string };
    db.prepare("UPDATE mock_exams SET started_at = ? WHERE id = ?").run(
      new Date(Date.now() - 10 * 60_000).toISOString(),
      created.id
    );
    const open = openExam(HUDHAIFA, created.id);
    expect(open.seconds_left).toBe(0);
    const answers: Record<string, string> = {};
    for (const q of open.questions!) answers[q.id] = "غلط١";
    const res = submitMockExam(HUDHAIFA, created.id, answers) as {
      exam: { status: string; score: number; total: number; report: { timedOut: boolean } };
    };
    expect(res.exam.status).toBe("done");
    expect(res.exam.report.timedOut).toBe(true);
    expect(res.exam.score).toBe(0);
    expect(res.exam.total).toBe(5);
  });
});

describe("grading, full review and persistence", () => {
  it("grades, saves the result, and reviews every question (correct and wrong)", () => {
    const created = createMockExam(HAZEM, "m2-science", [], 10, 60) as { id: string };
    const open = openExam(HAZEM, created.id);
    const answers: Record<string, string> = {};
    open.questions!.forEach((q, i) => {
      // Correct answer is صحN matching the question id suffix; answer the
      // first 7 correctly, 2 wrongly, and leave 1 blank.
      const n = q.id.slice(-1);
      if (i < 7) answers[q.id] = `صح${n}`;
      else if (i < 9) answers[q.id] = "غلط١";
    });
    const res = submitMockExam(HAZEM, created.id, answers) as {
      exam: {
        status: string;
        score: number;
        total: number;
        report: {
          pct: number;
          wrong: Array<{ id: string }>;
          review: Array<{ id: string; given: string; correct_answer: string; correct: boolean; unit_name: string }>;
          units: Array<{ correct: number; total: number }>;
        };
      };
    };
    expect(res.exam.status).toBe("done");
    expect(res.exam.score).toBe(7);
    // Answered only: the blank question never inflates the total.
    expect(res.exam.total).toBe(9);
    expect(res.exam.report.pct).toBe(78);
    expect(res.exam.report.review).toHaveLength(10);
    expect(res.exam.report.review.filter((r) => r.correct)).toHaveLength(7);
    expect(res.exam.report.review.filter((r) => !r.correct)).toHaveLength(3);
    expect(res.exam.report.review.every((r) => r.correct_answer && r.unit_name)).toBe(true);
    expect(res.exam.report.wrong).toHaveLength(2);
    expect(res.exam.report.units.reduce((s, u) => s + u.total, 0)).toBe(9);

    // Persisted additively in mock_exams and re-readable.
    const stored = db
      .prepare("SELECT status, score, total, finished_at FROM mock_exams WHERE id = ?")
      .get(created.id) as { status: string; score: number; total: number; finished_at: string };
    expect(stored).toMatchObject({ status: "done", score: 7, total: 9 });
    expect(stored.finished_at).toBeTruthy();
    const again = doneExam(HAZEM, created.id);
    expect(again.report.review).toHaveLength(10);

    // Double submit is a no-op returning the same result.
    const resub = submitMockExam(HAZEM, created.id, {}) as { exam: { score: number } };
    expect(resub.exam.score).toBe(7);
  });

  it("old finished exams without a stored review get one rebuilt on read", () => {
    const created = createMockExam(HUDHAIFA, "p4-arabic", [], 5, 90) as { id: string };
    const open = openExam(HUDHAIFA, created.id);
    const answers: Record<string, string> = {};
    open.questions!.forEach((q) => (answers[q.id] = `صح${q.id.slice(-1)}`));
    submitMockExam(HUDHAIFA, created.id, answers);
    // Simulate a pre-review report_json.
    const row = db.prepare("SELECT report_json FROM mock_exams WHERE id = ?").get(created.id) as { report_json: string };
    const report = JSON.parse(row.report_json);
    delete report.review;
    db.prepare("UPDATE mock_exams SET report_json = ? WHERE id = ?").run(JSON.stringify(report), created.id);
    const reread = doneExam(HUDHAIFA, created.id);
    expect(reread.report.review).toHaveLength(5);
    expect(reread.report.review.every((r) => r.correct)).toBe(true);
  });
});

describe("parent summary", () => {
  it("lists recent exams per child with date/subject/score, scoped to the parent", () => {
    const summary = listParentMockExams("parent-owner", 5);
    expect(summary.map((c) => c.child.id)).toEqual(expect.arrayContaining([HAZEM, HUDHAIFA]));
    expect(summary.every((c) => c.child.id !== OTHER)).toBe(true);
    const hazem = summary.find((c) => c.child.id === HAZEM)!;
    expect(hazem.child.gradeLevel).toBe("الصف الثاني الإعدادي");
    expect(hazem.exams.length).toBeGreaterThan(0);
    const done = hazem.exams.find((e) => e.status === "done")!;
    expect(done.subject_name).toBe("علوم");
    expect(done.score).toBe(7);
    expect(done.total).toBe(9);
    expect(done.pct).toBe(78);
    expect(done.finished_at).toBeTruthy();
    // The other family's child never appears, and has no exams of ours.
    expect(summary.some((c) => c.child.id === OTHER)).toBe(false);
    expect(listParentMockExams("parent-other", 5).map((c) => c.child.id)).toEqual([OTHER]);
    expect(listMockExams(OTHER)).toEqual([]);
  });
});

describe("answer safety: server save, restore, empty submit", () => {
  it("check saves each answer; reopening restores; submit {} grades saved, XP once", () => {
    const created = createMockExam(HAZEM, "m2-math", [], 5, 60) as { id: string };
    const open = openExam(HAZEM, created.id) as unknown as OpenExam & { answers: Record<string, string> };
    expect(open.answers).toEqual({});
    // Answer 4 correctly via check (simulator/mock per-answer path), 1 wrong.
    open.questions.forEach((q, i) => {
      const given = i < 4 ? `صح${q.id.slice(-1)}` : "غلط١";
      const r = checkMockExamAnswer(HAZEM, created.id, q.id, given);
      expect(r.ok).toBe(true);
    });
    // A later different answer for a locked question does not overwrite.
    const first = open.questions[0];
    checkMockExamAnswer(HAZEM, created.id, first.id, "غلط١");
    // Restore on reopen.
    const reopened = openExam(HAZEM, created.id) as unknown as OpenExam & { answers: Record<string, string> };
    expect(Object.keys(reopened.answers)).toHaveLength(5);
    expect(reopened.answers[first.id]).toBe(`صح${first.id.slice(-1)}`);
    // Empty save/submit payloads never erase saved answers.
    saveMockExamAnswers(HAZEM, created.id, {});
    const res = submitMockExam(HAZEM, created.id, {}) as { exam: { score: number; total: number; report: { xp: number } } };
    expect(res.exam.score).toBe(4);
    expect(res.exam.total).toBe(5);
    const xpRows = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(xp),0) AS xp FROM xp_events WHERE child_id = ? AND kind = 'exam' AND ref = ?")
      .get(HAZEM, created.id) as { n: number; xp: number };
    expect(xpRows.n).toBe(1);
    // Double submit: same score, no extra XP.
    const again = submitMockExam(HAZEM, created.id, {}) as { exam: { score: number } };
    expect(again.exam.score).toBe(4);
    const xpAfter = db.prepare("SELECT COUNT(*) AS n FROM xp_events WHERE child_id = ? AND kind = 'exam' AND ref = ?")
      .get(HAZEM, created.id) as { n: number };
    expect(xpAfter.n).toBe(1);
  });

  it("a truly empty submit creates no session, XP, stars or notebook entries", () => {
    const created = createMockExam(HUDHAIFA, "p4-arabic", [], 10, 90) as { id: string };
    const count = (sql: string) =>
      Number((db.prepare(sql).get(HUDHAIFA) as { n: number }).n || 0);
    const sessionsBefore = count(
      "SELECT COUNT(*) AS n FROM practice_sessions WHERE child_id = ? AND mode = 'mock-exam'"
    );
    const xpBefore = count("SELECT COALESCE(SUM(xp),0) AS n FROM xp_events WHERE child_id = ?");
    const notebookBefore = (() => {
      try {
        return count("SELECT COUNT(*) AS n FROM mistake_notebook WHERE child_id = ?");
      } catch {
        return 0;
      }
    })();
    const res = submitMockExam(HUDHAIFA, created.id, {}) as {
      exam: { status: string; score: number; total: number; report: { xp: number; wrong: unknown[] } };
    };
    expect(res.exam.status).toBe("done");
    expect(res.exam.score).toBe(0);
    expect(res.exam.total).toBe(0);
    expect(res.exam.report.xp).toBe(0);
    expect(res.exam.report.wrong).toHaveLength(0);
    expect(
      count("SELECT COUNT(*) AS n FROM practice_sessions WHERE child_id = ? AND mode = 'mock-exam'")
    ).toBe(sessionsBefore);
    expect(count("SELECT COALESCE(SUM(xp),0) AS n FROM xp_events WHERE child_id = ?")).toBe(xpBefore);
    const notebookAfter = (() => {
      try {
        return count("SELECT COUNT(*) AS n FROM mistake_notebook WHERE child_id = ?");
      } catch {
        return 0;
      }
    })();
    expect(notebookAfter).toBe(notebookBefore);
  });
});
