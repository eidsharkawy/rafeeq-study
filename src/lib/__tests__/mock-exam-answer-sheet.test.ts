import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-answer-sheet-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { createMockExam, ensureLearningSchema, getMockExam, submitMockExam } from "../learning";
import { buildAnswerSheet, mockExamGrade, type AnswerSheetReviewItem } from "../mock-exam-core";
import { getMockExamAnswerSheet } from "../mock-exam-answer-sheet";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

function item(partial: Partial<AnswerSheetReviewItem>): AnswerSheetReviewItem {
  return {
    id: "q",
    prompt: "سؤال؟",
    given: "",
    correct_answer: "صح",
    explanation_ar: "شرح",
    unit_name: "وحدة",
    correct: false,
    ...partial,
  };
}

describe("تقدير bands", () => {
  it("maps percentages to ممتاز / جيد جداً / جيد / مقبول / يحتاج مراجعة", () => {
    expect(mockExamGrade(100).label).toBe("ممتاز");
    expect(mockExamGrade(90).label).toBe("ممتاز");
    expect(mockExamGrade(89).label).toBe("جيد جداً");
    expect(mockExamGrade(80).label).toBe("جيد جداً");
    expect(mockExamGrade(79).label).toBe("جيد");
    expect(mockExamGrade(70).label).toBe("جيد");
    expect(mockExamGrade(69).label).toBe("مقبول");
    expect(mockExamGrade(60).label).toBe("مقبول");
    expect(mockExamGrade(59).label).toBe("يحتاج مراجعة");
    expect(mockExamGrade(0).label).toBe("يحتاج مراجعة");
    expect(mockExamGrade(Number.NaN).label).toBe("يحتاج مراجعة");
  });
});

describe("answer sheet builder (pure)", () => {
  it("per-question marks add up to the final score, blank is its own status", () => {
    const sheet = buildAnswerSheet([
      item({ id: "1", given: "صح", correct: true, unit_name: "أ" }),
      item({ id: "2", given: "غلط", correct: false, unit_name: "أ" }),
      item({ id: "3", given: "", correct: false, unit_name: "ب" }),
      item({ id: "4", given: "صح", correct: true, unit_name: "ب" }),
      item({ id: "5", given: "صح", correct: true, unit_name: "ب" }),
    ]);
    expect(sheet.rows.map((r) => r.status)).toEqual(["correct", "wrong", "blank", "correct", "correct"]);
    expect(sheet.rows.map((r) => r.earned)).toEqual([1, 0, 0, 1, 1]);
    expect(sheet.rows.every((r) => r.marks === 1)).toBe(true);
    expect(sheet.score).toBe(3);
    expect(sheet.total).toBe(5);
    expect(sheet.pct).toBe(60);
    expect(sheet.grade.label).toBe("مقبول");
    expect(sheet.counts).toEqual({ correct: 3, wrong: 1, blank: 1 });
    expect(sheet.units).toEqual([
      { name: "أ", earned: 1, marks: 2, pct: 50 },
      { name: "ب", earned: 2, marks: 3, pct: 67 },
    ]);
    expect(sheet.rows.map((r) => r.number)).toEqual([1, 2, 3, 4, 5]);
  });

  it("empty review is a zero sheet, not a crash", () => {
    const sheet = buildAnswerSheet([]);
    expect(sheet).toMatchObject({ score: 0, total: 0, pct: 0, counts: { correct: 0, wrong: 0, blank: 0 } });
  });
});

// --------------------------------------------------------------------------- DB-backed sheet

ensureLearningSchema();
const db = getDb();
const now = new Date().toISOString();
db.prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES ('sheet-kid', 'parent-1', 'حازم', 'الصف الثاني الإعدادي', ?)").run(now);
db.prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES ('sheet-other', 'parent-2', 'غريب', 'الصف الثاني الإعدادي', ?)").run(now);
db.prepare("INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('sheet-sci', NULL, 'lib:m2', 'علوم', 'subject', 'science', ?)").run(now);
db.prepare("INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('sheet-sci-u1', 'sheet-sci', 'lib:m2', 'الوحدة الأولى', 'unit', 'science', ?)").run(now);
for (let i = 1; i <= 10; i++) {
  db.prepare(
    `INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, created_at)
     VALUES (?, 'sheet-sci-u1', 'mcq', ?, ?, ?, 'شرح السؤال', ?)`
  ).run(`sheet-q${i}`, `سؤال ${i}`, JSON.stringify([`صح${i}`, "غلط١", "غلط٢"]), `صح${i}`, now);
}

describe("answer sheet from a real finished exam", () => {
  it("no sheet while the exam is active, full sheet after submit, scoped to the child", () => {
    const created = createMockExam("sheet-kid", "sheet-sci", [], 10, 60) as { id: string };
    // Active exam: correct answers must not leak through the sheet.
    expect(getMockExamAnswerSheet("sheet-kid", created.id)).toBeNull();

    const open = getMockExam("sheet-kid", created.id) as unknown as { questions: Array<{ id: string }> };
    const answers: Record<string, string> = {};
    open.questions.forEach((q, i) => {
      if (i < 8) answers[q.id] = `صح${q.id.slice(-1) === "0" ? 10 : q.id.slice(-1)}`;
      else if (i === 8) answers[q.id] = "غلط١";
      // last one blank
    });
    submitMockExam("sheet-kid", created.id, answers);

    const sheet = getMockExamAnswerSheet("sheet-kid", created.id)!;
    expect(sheet).not.toBeNull();
    expect(sheet.childName).toBe("حازم");
    expect(sheet.gradeLevel).toBe("الصف الثاني الإعدادي");
    expect(sheet.title).toContain("علوم");
    expect(sheet.finishedAt).toBeTruthy();
    expect(sheet.sheet.total).toBe(10);
    expect(sheet.sheet.score).toBe(8);
    expect(sheet.sheet.pct).toBe(80);
    expect(sheet.sheet.grade.label).toBe("جيد جداً");
    expect(sheet.sheet.counts).toEqual({ correct: 8, wrong: 1, blank: 1 });
    expect(sheet.sheet.rows.reduce((s, r) => s + r.earned, 0)).toBe(sheet.sheet.score);
    expect(sheet.sheet.rows.every((r) => r.prompt && r.correct_answer && r.unit_name)).toBe(true);

    // Another child (another family) gets nothing.
    expect(getMockExamAnswerSheet("sheet-other", created.id)).toBeNull();
    expect(getMockExamAnswerSheet("sheet-kid", "exam-missing")).toBeNull();
  });
});
