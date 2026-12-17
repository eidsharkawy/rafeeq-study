import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-golden-slice-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import { goldenSubjectsForChild } from "../game3d";
import { listGoldenTrees, pickGoldenMission, submitGoldenAnswer } from "../golden-slice";
import { recordItemReview } from "../learning";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

function seedChild(childId: string) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT OR IGNORE INTO children (id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(childId, "طالب الشريحة", "الصف الرابع", "lion", "#146B5E", 1, now);
  const gradeId = `grade-${childId}`;
  const subjectId = `subj-${childId}`;
  db.prepare(
    "INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(gradeId, null, childId, "الصف الرابع", "grade", "other", "الصف الرابع", "#146B5E", "book", "", 0, now);
  db.prepare(
    "INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(subjectId, gradeId, childId, "العلوم", "subject", "science", "الصف الرابع", "#146B5E", "book", "", 1, now);
  const questionId = `q-golden-${childId}`;
  db.prepare(
    "INSERT OR IGNORE INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(
    questionId,
    subjectId,
    "mcq",
    "ما الغاز الذي تتنفسه النباتات؟",
    JSON.stringify(["ثاني أكسيد الكربون", "الهيليوم", "الأرجون"]),
    "ثاني أكسيد الكربون",
    "النباتات تستخدم ثاني أكسيد الكربون في البناء الضوئي.",
    1,
    now
  );
  return questionId;
}

describe("golden slice (mistake mission + persistent tree)", () => {
  it("serves a public mission without the answer, plants once on correct, never on wrong", () => {
    const childId = "child-golden-1";
    const questionId = seedChild(childId);
    // A real mistake lands in the notebook with pending recovery points.
    recordItemReview(childId, "question", questionId, false, "quiz");

    const mission = pickGoldenMission(childId);
    expect(mission?.question.questionId).toBe(questionId);
    expect(mission?.subjectName).toBe("العلوم");
    expect(mission?.pendingPoints).toBeGreaterThan(0);
    const missionJson = JSON.stringify(mission);
    expect(missionJson).not.toContain("correctAnswer");
    expect(missionJson).not.toContain("correct_answer");
    expect(missionJson).not.toContain("explanation");
    expect(listGoldenTrees(childId)).toEqual([]);

    const wrong = submitGoldenAnswer(childId, questionId, "الهيليوم");
    expect(wrong.ok).toBe(true);
    if (!wrong.ok) throw new Error("expected ok");
    expect(wrong.correct).toBe(false);
    expect(wrong.xpEarned).toBe(0);
    expect(wrong.tree).toBeNull();
    expect(listGoldenTrees(childId)).toEqual([]);

    const right = submitGoldenAnswer(childId, questionId, "ثاني أكسيد الكربون");
    expect(right.ok).toBe(true);
    if (!right.ok) throw new Error("expected ok");
    expect(right.correct).toBe(true);
    expect(right.xpEarned).toBe(5);
    expect(right.recoveredPoints).toBeGreaterThan(0);
    expect(right.tree?.questionId).toBe(questionId);
    expect(right.treeCreated).toBe(true);
    expect(right.trees).toHaveLength(1);
    // The planted question is no longer offered as the next mission.
    expect(right.nextMission).toBeNull();
    expect(pickGoldenMission(childId)).toBeNull();

    // Answering again cannot plant a second tree or double the XP.
    const again = submitGoldenAnswer(childId, questionId, "ثاني أكسيد الكربون");
    if (again.ok) {
      expect(again.treeCreated).toBe(false);
      expect(again.xpEarned).toBe(0);
    }
    expect(listGoldenTrees(childId)).toHaveLength(1);
  });

  it("keeps trees and missions isolated per student and rejects foreign questions", () => {
    const childId = "child-golden-2";
    seedChild(childId);
    expect(pickGoldenMission(childId)).toBeNull();
    expect(listGoldenTrees(childId)).toEqual([]);
    const foreign = submitGoldenAnswer(childId, "q-golden-child-golden-1", "ثاني أكسيد الكربون");
    expect(foreign.ok).toBe(false);
    expect(listGoldenTrees(childId)).toEqual([]);
  });

  it("returns all visible subjects with color/icon/subjectType for the golden wing (no cap, no answers)", () => {
    const db = getDb();
    const childId = "child-golden-subjects";
    const now = new Date().toISOString();
    db.prepare(
      "INSERT OR IGNORE INTO children (id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(childId, "سلمى الذهبية", "الصف السادس", "owl", "#146B5E", 3, now);

    const gradeId = `grade-${childId}`;
    db.prepare(
      "INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(gradeId, null, childId, "الصف السادس", "grade", "other", "الصف السادس", "#146B5E", "book", "", 0, now);

    const specs: Array<[string, string, string, string, string]> = [
      ["gsubj-1", "العلوم", "science", "#0F766E", "flask"],
      ["gsubj-2", "الرياضيات", "math", "#2563EB", "calculator"],
      ["gsubj-3", "اللغة العربية", "arabic", "#B45309", "book-open"],
      ["gsubj-4", "اللغة الإنجليزية", "english", "#7C3AED", "globe"],
      ["gsubj-5", "الدراسات الاجتماعية", "social", "#C2410C", "map"],
      ["gsubj-6", "تكنولوجيا المعلومات", "other", "#0284C7", "cpu"],
      ["gsubj-7", "المهارات المهنية", "other", "#059669", "star"],
      ["gsubj-8", "التربية الدينية", "arabic", "#15803D", "moon"],
      ["gsubj-9", "التربية الفنية", "other", "#DB2777", "palette"],
      ["gsubj-10", "المراجعة النهائية", "other", "#4F46E5", "award"],
    ];
    for (let i = 0; i < specs.length; i++) {
      const [id, name, stype, color, icon] = specs[i];
      db.prepare(
        "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(id, gradeId, childId, name, "subject", stype, "الصف السادس", color, icon, "", i + 1, now);
    }

    const subjects = goldenSubjectsForChild(childId);
    expect(subjects.length).toBeGreaterThanOrEqual(10);
    expect(subjects).toContainEqual({
      id: "gsubj-1",
      name: "العلوم",
      color: "#0F766E",
      icon: "flask",
      subjectType: "science",
      gradeLevel: "الصف السادس",
    });
    expect(subjects).toContainEqual({
      id: "gsubj-10",
      name: "المراجعة النهائية",
      color: "#4F46E5",
      icon: "award",
      subjectType: "other",
      gradeLevel: "الصف السادس",
    });

    const json = JSON.stringify(subjects);
    expect(json).not.toContain("correct_answer");
    expect(json).not.toContain("correctAnswer");
    expect(json).not.toContain("explanation");
  });
});
