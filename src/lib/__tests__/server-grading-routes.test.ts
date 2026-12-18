import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-grading-routes-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ student: "", parent: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === "rafeeq_student_session" && jar.student) return { value: jar.student };
      if (name === "rafeeq_parent_session" && jar.parent) return { value: jar.parent };
      return undefined;
    },
  }),
}));

import { createSessionToken, createStudentSessionToken } from "../auth";
import { closeDb, getChildPasswordVersion, getDb } from "../db";
import { POST as postLearnAnswer } from "../../app/api/learn/answer/route";
import { POST as postPractice } from "../../app/api/practice/route";
import { GET as getQuestions } from "../../app/api/questions/route";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient file lock
  }
});

const CHILD = "child-routes-1";
const FOLDER = "subj-routes-1";
const FOREIGN = "subj-routes-foreign";

function req(url: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeAll(() => {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT OR IGNORE INTO children (id, name, grade_level, avatar, color, sort_order, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(CHILD, "طالب مسارات", "الصف الرابع", "lion", "#146B5E", 1, "h", "s", now);
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(FOLDER, null, CHILD, "العلوم", "subject", "science", "الصف الرابع", "#146B5E", "book", "", 1, now);
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(FOREIGN, null, "child-routes-other", "علوم آخر", "subject", "science", "الصف الرابع", "#2563EB", "book", "", 1, now);
  db.prepare(
    "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run("q-routes-1", FOLDER, "mcq", "ما مصدر الضوء؟", JSON.stringify(["الشمس", "القمر"]), "الشمس", "الشمس نجم", 1, now);
  db.prepare(
    "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run("q-routes-foreign", FOREIGN, "mcq", "سؤال خاص", JSON.stringify(["أ", "ب"]), "أ", "", 1, now);

  jar.student = createStudentSessionToken(CHILD, getChildPasswordVersion(CHILD)!);
  jar.parent = "";
});

function asStudent() {
  jar.student = createStudentSessionToken(CHILD, getChildPasswordVersion(CHILD)!);
  jar.parent = "";
}

describe("POST /api/learn/answer — server grading only", () => {
  it("rejects the old client-trusted {correct} payload", async () => {
    asStudent();
    const res = await postLearnAnswer(req("http://localhost/api/learn/answer", { id: "q-routes-1", correct: true }));
    expect(res.status).toBe(400);
  });

  it("grades the submitted answer and reveals the correct one only after answering", async () => {
    asStudent();
    const wrong = await postLearnAnswer(req("http://localhost/api/learn/answer", { id: "q-routes-1", answer: "القمر" }));
    expect(wrong.status).toBe(200);
    const wrongBody = await wrong.json();
    expect(wrongBody.correct).toBe(false);
    expect(wrongBody.correct_answer).toBe("الشمس");

    const right = await postLearnAnswer(req("http://localhost/api/learn/answer", { id: "q-routes-1", answer: "الشمس" }));
    expect((await right.json()).correct).toBe(true);
  });

  it("forbids another child's question", async () => {
    asStudent();
    const res = await postLearnAnswer(req("http://localhost/api/learn/answer", { id: "q-routes-foreign", answer: "أ" }));
    expect(res.status).toBe(403);
  });
});

describe("POST /api/practice — answers_complete overrides client score", () => {
  it("ignores a forged score/total when answers are submitted", async () => {
    asStudent();
    const res = await postPractice(
      req("http://localhost/api/practice", {
        folder_id: FOLDER,
        mode: "subject-quiz",
        score: 500,
        total: 500,
        answers: [{ id: "q-routes-1", answer: "القمر" }],
        answers_complete: true,
      })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.server_score).toBe(0);
    expect(body.server_total).toBe(1);
    expect(body.xp_earned).toBe(0);
  });

  it("rejects an answers_complete set with no gradeable answers", async () => {
    asStudent();
    const res = await postPractice(
      req("http://localhost/api/practice", {
        folder_id: FOLDER,
        mode: "subject-quiz",
        score: 10,
        total: 10,
        answers: [{ id: "q-routes-foreign", answer: "أ" }],
        answers_complete: true,
      })
    );
    expect(res.status).toBe(400);
  });
});

describe("GET /api/questions — student gets no answers, parent keeps full rows", () => {
  it("strips answers for a student session", async () => {
    asStudent();
    const res = await getQuestions(new Request(`http://localhost/api/questions?folderId=${FOLDER}`));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.questions).toHaveLength(1);
    expect(body.questions[0].correct_answer).toBe("");
    expect(JSON.stringify(body)).not.toContain("الشمس نجم");
  });

  it("returns full rows for a parent session", async () => {
    jar.student = "";
    jar.parent = createSessionToken("parent-owner");
    const res = await getQuestions(new Request(`http://localhost/api/questions?folderId=${FOLDER}`));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.questions[0].correct_answer).toBe("الشمس");
  });
});
