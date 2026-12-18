import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-grading-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import {
  gradeAnswerSet,
  gradeQuestionForChild,
  parseSyntheticQuestionId,
  toPublicLearnQuestion,
} from "../server-grading";
import type { QuizQuestion } from "../types";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient file lock
  }
});

const CHILD = "child-grading-1";
const OTHER = "child-grading-2";
const FOLDER = "subj-grading-1";
const FOREIGN_FOLDER = "subj-grading-foreign";

beforeAll(() => {
  const db = getDb();
  const now = new Date().toISOString();
  for (const [id, name] of [
    [CHILD, "طالب تصحيح"],
    [OTHER, "طالب آخر"],
  ] as const) {
    db.prepare(
      "INSERT OR IGNORE INTO children (id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(id, name, "الصف الرابع", "lion", "#146B5E", 1, now);
  }
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(FOLDER, null, CHILD, "العلوم", "subject", "science", "الصف الرابع", "#146B5E", "book", "", 1, now);
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(FOREIGN_FOLDER, null, OTHER, "علوم آخر", "subject", "science", "الصف الرابع", "#2563EB", "book", "", 1, now);
  db.prepare(
    "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run("q-grading-1", FOLDER, "mcq", "ما مصدر الضوء؟", JSON.stringify(["الشمس", "القمر"]), "الشمس", "الشمس نجم", 1, now);
  db.prepare(
    "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run("q-grading-foreign", FOREIGN_FOLDER, "mcq", "سؤال خاص", JSON.stringify(["أ", "ب"]), "أ", "", 1, now);
  db.prepare(
    "INSERT INTO vocab_words (id, folder_id, word, meaning_ar, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run("w-grading-1", FOLDER, "apple", "تفاحة", now);
  db.prepare(
    "INSERT INTO study_cards (id, folder_id, front, back, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run("c-grading-1", FOLDER, "عاصمة مصر؟", "القاهرة", now);
});

describe("toPublicLearnQuestion", () => {
  it("strips correct_answer and explanation_ar", () => {
    const q = {
      id: "q-grading-1",
      folder_id: FOLDER,
      question_type: "mcq",
      prompt: "ما مصدر الضوء؟",
      options: ["الشمس", "القمر"],
      correct_answer: "الشمس",
      explanation_ar: "الشمس نجم",
      difficulty: 1,
      created_at: "",
    } as QuizQuestion;
    const pub = toPublicLearnQuestion(q);
    expect(pub.correct_answer).toBe("");
    expect(pub.explanation_ar).toBe("");
    expect(JSON.stringify(pub)).not.toContain("الشمس نجم");
    expect(pub.options).toEqual(["الشمس", "القمر"]);
  });
});

describe("gradeQuestionForChild", () => {
  it("grades a real question server-side, right and wrong", () => {
    expect(gradeQuestionForChild(CHILD, "q-grading-1", "الشمس")?.correct).toBe(true);
    expect(gradeQuestionForChild(CHILD, "q-grading-1", "القمر")?.correct).toBe(false);
    expect(gradeQuestionForChild(CHILD, "q-grading-1", "الشمس")?.correctAnswer).toBe("الشمس");
  });

  it("refuses questions of another child and unknown ids", () => {
    expect(gradeQuestionForChild(CHILD, "q-grading-foreign", "أ")).toBeNull();
    expect(gradeQuestionForChild(CHILD, "q-nope", "أ")).toBeNull();
  });

  it("grades synthetic word/card questions from their source rows", () => {
    // ena: meaning of the word
    expect(gradeQuestionForChild(CHILD, "synth-w-ena-w-grading-1-0", "تفاحة")?.correct).toBe(true);
    expect(gradeQuestionForChild(CHILD, "synth-w-ena-w-grading-1-0", "موزة")?.correct).toBe(false);
    // aen: the word itself
    expect(gradeQuestionForChild(CHILD, "synth-w-aen-w-grading-1-1", "apple")?.correct).toBe(true);
    // tf: variant parity decides (even = صح, odd = خطأ)
    expect(gradeQuestionForChild(CHILD, "synth-w-tf-w-grading-1-0", "صح")?.correct).toBe(true);
    expect(gradeQuestionForChild(CHILD, "synth-w-tf-w-grading-1-1", "خطأ")?.correct).toBe(true);
    expect(gradeQuestionForChild(CHILD, "synth-w-tf-w-grading-1-1", "صح")?.correct).toBe(false);
    // card mcq: the card back
    expect(gradeQuestionForChild(CHILD, "synth-c-mcq-c-grading-1-0", "القاهرة")?.correct).toBe(true);
    // foreign word is not gradeable for this child
    expect(gradeQuestionForChild(OTHER, "synth-w-ena-w-grading-1-0", "تفاحة")).toBeNull();
  });

  it("parseSyntheticQuestionId validates formats", () => {
    expect(parseSyntheticQuestionId("synth-w-ena-w-grading-1-0")?.format).toBe("ena");
    expect(parseSyntheticQuestionId("synth-c-tf-c-grading-1-3")?.variant).toBe(3);
    expect(parseSyntheticQuestionId("synth-w-zzz-w-1-0")).toBeNull();
    expect(parseSyntheticQuestionId("q-grading-1")).toBeNull();
  });
});

describe("gradeAnswerSet", () => {
  it("recomputes score/total, dedupes ids, drops invisible questions", () => {
    const res = gradeAnswerSet(CHILD, [
      { id: "q-grading-1", answer: "الشمس" },
      { id: "q-grading-1", answer: "القمر" }, // duplicate: first wins
      { id: "q-grading-foreign", answer: "أ" }, // invisible: dropped
      { id: "synth-w-ena-w-grading-1-0", answer: "موزة" }, // wrong
    ]);
    expect(res.total).toBe(2);
    expect(res.score).toBe(1);
  });
});
