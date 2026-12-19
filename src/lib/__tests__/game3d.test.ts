import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-game3d-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it, vi } from "vitest";

const studentCookieJar = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "rafeeq_student_session" && studentCookieJar.token
        ? { value: studentCookieJar.token }
        : undefined,
  }),
}));

import { createStudentSessionToken } from "../auth";
import { closeDb, getChildPasswordVersion, getDb } from "../db";
import { GET as getGame3dQuestion } from "../../app/api/game3d/question/route";
import { recordItemReview } from "../learning";
import {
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
  it("awards 5 XP once per question per day, 0 on wrong, with no daily cap", () => {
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

    for (let i = 2; i <= 13; i++) {
      expect(awardGame3dXp(childId, `q-${i}`, true)).toBe(GAME3D_XP_PER_CORRECT);
    }
    const summary = getGamificationSummary(childId);
    expect(summary.xpToday).toBe(13 * GAME3D_XP_PER_CORRECT);
    expect(summary.xpTotal).toBe(13 * GAME3D_XP_PER_CORRECT);
  });

  it("gameSubjectsForChild returns ALL visible subjects, no cap", () => {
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
    // All 10 grade subjects (plus any foundation subjects) — nothing capped.
    expect(subjects.length).toBeGreaterThanOrEqual(10);
    expect(subjects).toContainEqual({
      id: "subj-game3d-1",
      name: "مادة 1",
      color: "#146B5E",
      icon: "book",
      subjectType: "science",
    });
    expect(subjects).toContainEqual({
      id: "subj-game3d-10",
      name: "مادة 10",
      color: "#146B5E",
      icon: "book",
      subjectType: "science",
    });
  });
});

describe("GET /api/game3d/question per-subject isolation", () => {
  it("returns only the requested folderId's questions, returns 404 when empty, and rejects foreign folders", async () => {
    const db = getDb();
    const now = new Date().toISOString();
    const childId = "child-qroute-1";
    const otherChildId = "child-qroute-2";

    db.prepare(
      "INSERT OR IGNORE INTO children (id, name, grade_level, avatar, color, sort_order, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(childId, "طالب فصول", "الصف الرابع", "lion", "#146B5E", 10, "test-hash-qroute-1", "test-salt-1", now);
    db.prepare(
      "INSERT OR IGNORE INTO children (id, name, grade_level, avatar, color, sort_order, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(otherChildId, "طالب آخر", "الصف الرابع", "cat", "#2563EB", 11, "test-hash-qroute-2", "test-salt-2", now);

    const gradeId = "grade-qroute-1";
    const otherGradeId = "grade-qroute-2";
    db.prepare(
      "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(gradeId, null, childId, "الصف الرابع", "grade", "other", "الصف الرابع", "#146B5E", "book", "", 0, now);
    db.prepare(
      "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(otherGradeId, null, otherChildId, "الصف الرابع", "grade", "other", "الصف الرابع", "#2563EB", "book", "", 0, now);

    const sciId = "subj-qroute-sci";
    const mathId = "subj-qroute-math";
    const engId = "subj-qroute-eng";
    const emptyArId = "subj-qroute-ar-empty";
    const fillOnlyId = "subj-qroute-fill-only";
    const foreignId = "subj-qroute-foreign";

    const folderSpecs: Array<[string, string, string, string, string]> = [
      [sciId, gradeId, childId, "العلوم", "science"],
      [mathId, gradeId, childId, "الرياضيات", "math"],
      [engId, gradeId, childId, "اللغة الإنجليزية", "english"],
      [emptyArId, gradeId, childId, "اللغة العربية", "arabic"],
      [fillOnlyId, gradeId, childId, "الدراسات", "social"],
      [foreignId, otherGradeId, otherChildId, "علوم طالب آخر", "science"],
    ];
    for (let i = 0; i < folderSpecs.length; i++) {
      const [id, pid, cid, name, stype] = folderSpecs[i];
      db.prepare(
        "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(id, pid, cid, name, "subject", stype, "الصف الرابع", "#146B5E", "book", "", i + 1, now);
    }

    db.prepare(
      "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("q-route-sci-1", sciId, "mcq", "سؤال علوم: ما مصدر الضوء؟", JSON.stringify(["الشمس", "القمر"]), "الشمس", "الشمس نجم مضيء", 1, now);
    db.prepare(
      "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("q-route-math-1", mathId, "mcq", "سؤال رياضيات: ٦ × ٧؟", JSON.stringify(["٤٢", "٤٠"]), "٤٢", "٦ × ٧ = ٤٢", 1, now);
    db.prepare(
      "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("q-route-eng-1", engId, "mcq", "English Q: Hello means?", JSON.stringify(["مرحباً", "وداعاً"]), "مرحباً", "Hello = مرحباً", 1, now);
    db.prepare(
      "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("q-route-fill-1", fillOnlyId, "fill_blank", "أكمل الفراغ", JSON.stringify([]), "مصر", "", 1, now);
    db.prepare(
      "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run("q-route-foreign-1", foreignId, "mcq", "سؤال خاص بطالب آخر", JSON.stringify(["أ", "ب"]), "أ", "", 1, now);

    // Record an open English mistake to verify classroom folderId queries NEVER substitute the mistake mission
    recordItemReview(childId, "question", "q-route-eng-1", false, "quiz");

    const pv = getChildPasswordVersion(childId);
    expect(pv).toBeTruthy();
    studentCookieJar.token = createStudentSessionToken(childId, pv!);

    // 1. Science classroom -> ONLY science question, no answer leaked
    const sciRes = await getGame3dQuestion(
      new Request(`http://localhost/api/game3d/question?folderId=${sciId}`)
    );
    expect(sciRes.status).toBe(200);
    const sciBody = (await sciRes.json()) as { question: { questionId: string; prompt: string }; subject: { id: string; name: string } };
    expect(sciBody.subject.id).toBe(sciId);
    expect(sciBody.question.questionId).toBe("q-route-sci-1");
    expect(JSON.stringify(sciBody)).not.toContain("correct_answer");
    expect(JSON.stringify(sciBody)).not.toContain("correctAnswer");
    expect(JSON.stringify(sciBody)).not.toContain("explanation");

    // 2. Math classroom -> ONLY math question
    const mathRes = await getGame3dQuestion(
      new Request(`http://localhost/api/game3d/question?folderId=${mathId}`)
    );
    expect(mathRes.status).toBe(200);
    const mathBody = (await mathRes.json()) as { question: { questionId: string }; subject: { id: string } };
    expect(mathBody.subject.id).toBe(mathId);
    expect(mathBody.question.questionId).toBe("q-route-math-1");

    // 3. Empty Arabic subject -> 404 Arabic message, NEVER substitutes English/Science/Math
    const emptyRes = await getGame3dQuestion(
      new Request(`http://localhost/api/game3d/question?folderId=${emptyArId}`)
    );
    expect(emptyRes.status).toBe(404);
    const emptyBody = (await emptyRes.json()) as { error: string; question?: unknown };
    expect(emptyBody.error).toBe("لا توجد أسئلة متاحة في هذه المادة بعد");
    expect(emptyBody.question).toBeUndefined();

    // 4. Subject with only non-playable fill_blank -> 404 Arabic message
    const fillRes = await getGame3dQuestion(
      new Request(`http://localhost/api/game3d/question?folderId=${fillOnlyId}`)
    );
    expect(fillRes.status).toBe(404);
    const fillBody = (await fillRes.json()) as { error: string };
    expect(fillBody.error).toBe("لا توجد أسئلة متاحة في هذه المادة بعد");

    // 5. Foreign student's folder -> 403
    const foreignRes = await getGame3dQuestion(
      new Request(`http://localhost/api/game3d/question?folderId=${foreignId}`)
    );
    expect(foreignRes.status).toBe(403);

    studentCookieJar.token = "";
  });
});
