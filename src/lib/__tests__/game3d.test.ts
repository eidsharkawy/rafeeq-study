import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-game3d-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import {
  GAME3D_DAILY_XP_CAP,
  GAME3D_XP_PER_CORRECT,
  awardGame3dXp,
  gameSubjectsForChild,
  isAnswerCorrect,
  normalizeAnswer,
  pickGameQuestion,
  shuffleOptions,
  toPublicQuestion,
  type GameQuestionInput,
} from "../game3d";
import { getGamificationSummary } from "../gamification";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

describe("game3d pure helpers", () => {
  it("normalizeAnswer trims and collapses spaces", () => {
    expect(normalizeAnswer("  القاهرة  ")).toBe("القاهرة");
    expect(normalizeAnswer("نهر   النيل\t\nالعظيم")).toBe("نهر النيل العظيم");
    expect(normalizeAnswer("   ")).toBe("");
    expect(normalizeAnswer("")).toBe("");
  });

  it("isAnswerCorrect compares normalized answers and rejects empty input", () => {
    expect(isAnswerCorrect("  نهر   النيل ", "نهر النيل")).toBe(true);
    expect(isAnswerCorrect("القاهرة", "الإسكندرية")).toBe(false);
    expect(isAnswerCorrect("", "")).toBe(false);
    expect(isAnswerCorrect("   ", "   ")).toBe(false);
  });

  it("shuffleOptions returns a shuffled copy with the exact same elements", () => {
    const original = ["أ", "ب", "ج", "د"];
    const values = [0.1, 0.9, 0.3];
    let i = 0;
    const shuffled = shuffleOptions(original, () => values[i++ % values.length]);

    expect(shuffled).not.toBe(original);
    expect(original).toEqual(["أ", "ب", "ج", "د"]);
    expect([...shuffled].sort()).toEqual([...original].sort());
    expect(shuffled).toHaveLength(original.length);
  });

  it("toPublicQuestion strips correct_answer and explanation_ar", () => {
    const q: GameQuestionInput = {
      id: "q-1",
      question_type: "mcq",
      prompt: "  ما عاصمة   مصر؟ ",
      options: ["القاهرة", "الرياض", "تونس"],
      correct_answer: "القاهرة",
      explanation_ar: "القاهرة هي عاصمة جمهورية مصر العربية.",
    };

    const pub = toPublicQuestion(q);
    expect(pub).toEqual({
      questionId: "q-1",
      prompt: "ما عاصمة مصر؟",
      options: ["القاهرة", "الرياض", "تونس"],
    });
    expect("correct_answer" in pub).toBe(false);
    expect("correctAnswer" in pub).toBe(false);
    expect("explanation_ar" in pub).toBe(false);
    expect("explanation" in pub).toBe(false);
  });

  it("pickGameQuestion filters out fill_blank, <2 options, and corrupt mcq questions", () => {
    const badQuestions: GameQuestionInput[] = [
      {
        id: "q-fill",
        question_type: "fill_blank",
        prompt: "أكمل الفراغ",
        options: ["واحد", "اثنان"],
        correct_answer: "واحد",
      },
      {
        id: "q-one-opt",
        question_type: "mcq",
        prompt: "سؤال بخيار واحد",
        options: ["فقط", "  "],
        correct_answer: "فقط",
      },
      {
        id: "q-dup-opt",
        question_type: "mcq",
        prompt: "خيارات مكررة",
        options: ["نعم", "  نعم  "],
        correct_answer: "نعم",
      },
      {
        id: "q-missing-correct",
        question_type: "mcq",
        prompt: "الإجابة غير موجودة بالخيارات",
        options: ["أ", "ب", "ج"],
        correct_answer: "د",
      },
      {
        id: "q-empty-prompt",
        question_type: "mcq",
        prompt: "   ",
        options: ["أ", "ب"],
        correct_answer: "أ",
      },
    ];

    expect(pickGameQuestion(badQuestions, () => 0)).toBeNull();

    const validMcq: GameQuestionInput = {
      id: "q-valid",
      question_type: "mcq",
      prompt: "كم عدد أيام الأسبوع؟",
      options: ["5", "7", "10"],
      correct_answer: "7",
    };

    const picked = pickGameQuestion([...badQuestions, validMcq], () => 0.5);
    expect(picked?.id).toBe("q-valid");
    expect(picked?.options).toEqual(["5", "7", "10"]);
  });

  it("pickGameQuestion handles true_false labels as stored even when options array is empty", () => {
    const tfAr: GameQuestionInput = {
      id: "q-tf-ar",
      question_type: "true_false",
      prompt: "الشمس تشرق من الشرق",
      options: [],
      correct_answer: "صح",
    };
    const pickedAr = pickGameQuestion([tfAr], () => 0);
    expect(pickedAr?.id).toBe("q-tf-ar");
    expect(pickedAr?.options).toEqual(["صح", "خطأ"]);
    expect(isAnswerCorrect(pickedAr!.options[0], tfAr.correct_answer)).toBe(true);

    const tfSawab: GameQuestionInput = {
      id: "q-tf-sawab",
      question_type: "true_false",
      prompt: "الأرض تدور حول الشمس",
      options: [],
      correct_answer: "صواب",
    };
    const pickedSawab = pickGameQuestion([tfSawab], () => 0);
    expect(pickedSawab?.options).toEqual(["صواب", "خطأ"]);

    const tfEn: GameQuestionInput = {
      id: "q-tf-en",
      question_type: "true_false",
      prompt: "Water freezes at 0C",
      options: [],
      correct_answer: "True",
    };
    const pickedEn = pickGameQuestion([tfEn], () => 0);
    expect(pickedEn?.options).toEqual(["True", "False"]);
  });
});

describe("game3d server helpers (XP + subjects)", () => {
  it("awards 5 XP once per question per day, 0 on wrong, and enforces daily cap of 60", () => {
    const db = getDb();
    const childId = "child-game3d-xp";
    db.prepare(
      "INSERT OR IGNORE INTO children (id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(childId, "طالب تجريبي", "الصف الرابع", "lion", "#146B5E", 1, new Date().toISOString());

    // Wrong answer awards 0 XP
    expect(awardGame3dXp(childId, "q-1", false)).toBe(0);

    // First correct answer for q-1 awards 5 XP
    expect(awardGame3dXp(childId, "q-1", true)).toBe(GAME3D_XP_PER_CORRECT);

    // Repeating same question on the same day awards 0 XP
    expect(awardGame3dXp(childId, "q-1", true)).toBe(0);

    // 11 more distinct questions reach 12 * 5 = 60 XP cap
    for (let i = 2; i <= 12; i++) {
      expect(awardGame3dXp(childId, `q-${i}`, true)).toBe(GAME3D_XP_PER_CORRECT);
    }

    // 13th distinct question today is capped at 0
    expect(awardGame3dXp(childId, "q-13", true)).toBe(0);

    const summary = getGamificationSummary(childId);
    expect(summary.xpToday).toBe(GAME3D_DAILY_XP_CAP);
    expect(summary.xpTotal).toBe(GAME3D_DAILY_XP_CAP);
  });

  it("gameSubjectsForChild returns up to 8 visible subject summaries", () => {
    const db = getDb();
    const childId = "child-game3d-subjects";
    const now = new Date().toISOString();
    db.prepare(
      "INSERT OR IGNORE INTO children (id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(childId, "سارة تجريبي", "الصف الخامس", "cat", "#146B5E", 2, now);

    const gradeId = "grade-game3d";
    db.prepare(
      "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(gradeId, null, childId, "الصف الخامس", "grade", "other", "الصف الخامس", "#146B5E", "book", "", 0, now);

    for (let i = 1; i <= 10; i++) {
      db.prepare(
        "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(`subj-game3d-${i}`, gradeId, childId, `مادة ${i}`, "subject", "science", "الصف الخامس", "#146B5E", "book", "", i, now);
    }

    const subjects = gameSubjectsForChild(childId);
    expect(subjects).toHaveLength(8);
    expect(subjects[0]).toEqual({ id: "subj-game3d-1", name: "مادة 1" });
    expect(subjects[7]).toEqual({ id: "subj-game3d-8", name: "مادة 8" });
  });
});
