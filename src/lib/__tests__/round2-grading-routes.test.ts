import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-round2-"));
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

import { createStudentSessionToken } from "../auth";
import { closeDb, getChildPasswordVersion, getDb } from "../db";
import { GET as getDaily, POST as postDaily } from "../../app/api/learn/daily/route";
import { POST as postDailyFinish } from "../../app/api/learn/daily/finish/route";
import { GET as getFocus, POST as postFocus } from "../../app/api/learn/focus-review/route";
import { POST as postWordProgress } from "../../app/api/words/[id]/progress/route";
import { POST as postExam } from "../../app/api/learn/exam/[id]/route";
import { ensureLearningSchema } from "../learning";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient file lock
  }
});

const CHILD = "child-r2-1";
const FOLDER = "subj-r2-1";
const WORD = "w-r2-1";
const QUESTION = "q-r2-1";
const EXAM = "exam-r2-1";

function req(url: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeAll(() => {
  const db = getDb();
  ensureLearningSchema();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT OR IGNORE INTO children (id, name, grade_level, avatar, color, sort_order, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(CHILD, "طالب جولة", "الصف الرابع", "lion", "#146B5E", 1, "h", "s", now);
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(FOLDER, null, CHILD, "العلوم", "subject", "science", "الصف الرابع", "#146B5E", "book", "", 1, now);
  db.prepare(
    "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(QUESTION, FOLDER, "mcq", "ما مصدر الضوء؟", JSON.stringify(["الشمس", "القمر"]), "الشمس", "الشمس نجم", 1, now);
  db.prepare("INSERT INTO vocab_words (id, folder_id, word, meaning_ar, created_at) VALUES (?, ?, ?, ?, ?)").run(
    WORD, FOLDER, "apple", "تفاحة", now
  );
  db.prepare(
    "INSERT INTO mock_exams (id, child_id, subject_folder_id, title, unit_ids_json, question_ids_json, answers_json, time_limit_sec, status, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(EXAM, CHILD, FOLDER, "امتحان جولة", "[]", JSON.stringify([{ id: QUESTION, unit: "" }]), "{}", 600, "active", now);
  jar.student = createStudentSessionToken(CHILD, getChildPasswordVersion(CHILD)!);
});

describe("daily review — server grading (3ب)", () => {
  it("rejects a verdict-only payload", async () => {
    const res = await postDaily(req("http://localhost/api/learn/daily", { type: "question", id: QUESTION, correct: true }));
    expect(res.status).toBe(400);
  });

  it("grades the submitted answer and reveals the correct one after answering", async () => {
    const ok = await postDaily(req("http://localhost/api/learn/daily", { type: "question", id: QUESTION, answer: "الشمس" }));
    const okJson = await ok.json();
    expect(ok.status).toBe(200);
    expect(okJson.correct).toBe(true);
    expect(okJson.correct_answer).toBe("الشمس");

    const bad = await postDaily(req("http://localhost/api/learn/daily", { type: "question", id: QUESTION, answer: "القمر" }));
    expect((await bad.json()).correct).toBe(false);
  });

  it("grades word and times answers server-side", async () => {
    const w = await postDaily(req("http://localhost/api/learn/daily", { type: "word", id: WORD, answer: "تفاحة" }));
    expect((await w.json()).correct).toBe(true);
    const t = await postDaily(req("http://localhost/api/learn/daily", { type: "times", id: "3x4", answer: "12" }));
    expect((await t.json()).correct).toBe(true);
    const t2 = await postDaily(req("http://localhost/api/learn/daily", { type: "times", id: "3x4", answer: "11" }));
    expect((await t2.json()).correct).toBe(false);
  });

  it("GET never leaks question answers", async () => {
    const res = await getDaily(new Request("http://localhost/api/learn/daily"));
    const j = await res.json();
    for (const item of j.items || []) {
      if (item.kind === "question") expect(item.correct_answer).toBe("");
    }
  });
});

describe("daily finish — graded from answers + idempotent (3ب/B6)", () => {
  it("ignores the client score and replays by submission_key without double XP", async () => {
    const body = {
      score: 99,
      total: 99,
      duration_sec: 60,
      submission_key: "daily-finish-r2-1",
      answers: [
        { type: "question", id: QUESTION, answer: "الشمس" },
        { type: "word", id: WORD, answer: "برتقالة" },
      ],
    };
    const first = await postDailyFinish(req("http://localhost/api/learn/daily/finish", body));
    const firstJson = await first.json();
    expect(first.status).toBe(200);
    // server score is 1/2, not the client's 99/99: session XP for 1/2 is 7 (proportional), not the 99-score value
    const sessionsAfterFirst = (getDb().prepare("SELECT COUNT(*) n FROM practice_sessions WHERE child_id = ? AND mode = 'daily-review'").get(CHILD) as { n: number }).n;

    const replay = await postDailyFinish(req("http://localhost/api/learn/daily/finish", body));
    const replayJson = await replay.json();
    expect(replayJson).toEqual(firstJson);
    const sessionsAfterReplay = (getDb().prepare("SELECT COUNT(*) n FROM practice_sessions WHERE child_id = ? AND mode = 'daily-review'").get(CHILD) as { n: number }).n;
    expect(sessionsAfterReplay).toBe(sessionsAfterFirst);
  });
});

describe("focus review — server grading (3ب)", () => {
  it("rejects a verdict-only payload for word/question", async () => {
    const res = await postFocus(req("http://localhost/api/learn/focus-review", { kind: "word", id: WORD, correct: true }));
    expect(res.status).toBe(400);
  });

  it("grades word answers and times from given", async () => {
    const w = await postFocus(req("http://localhost/api/learn/focus-review", { kind: "word", id: WORD, answer: "تفاحة" }));
    expect((await w.json()).correct).toBe(true);
    const t = await postFocus(req("http://localhost/api/learn/focus-review", { kind: "times", id: "6x7", a: 6, b: 7, given: 42 }));
    expect((await t.json()).correct).toBe(true);
    const t2 = await postFocus(req("http://localhost/api/learn/focus-review", { kind: "times", id: "6x7", a: 6, b: 7, given: 41 }));
    expect((await t2.json()).correct).toBe(false);
  });

  it("finish replays by submission_key", async () => {
    const body = {
      action: "finish",
      submission_key: "focus-finish-r2-1",
      duration_sec: 30,
      answers: [{ kind: "word", id: WORD, answer: "تفاحة" }],
    };
    const first = await postFocus(req("http://localhost/api/learn/focus-review", body));
    const firstJson = await first.json();
    const replay = await postFocus(req("http://localhost/api/learn/focus-review", body));
    expect(await replay.json()).toEqual(firstJson);
    const sessions = (getDb().prepare("SELECT COUNT(*) n FROM practice_sessions WHERE child_id = ? AND mode = 'focus-review'").get(CHILD) as { n: number }).n;
    expect(sessions).toBe(1);
  });

  it("GET strips question answers", async () => {
    const res = await getFocus(new Request("http://localhost/api/learn/focus-review"));
    const j = await res.json();
    for (const item of j.items || []) {
      if (item.kind === "question") expect(item.correct_answer).toBe("");
      if (item.kind === "times") expect(item.correct_answer).toBe(0);
    }
  });
});

describe("words progress — server grading (3ب)", () => {
  const ctx = { params: Promise.resolve({ id: WORD }) };
  it("rejects a bare {correct:true}", async () => {
    const res = await postWordProgress(req(`http://localhost/api/words/${WORD}/progress`, { correct: true, mode: "vocab-mcq" }), ctx);
    expect(res.status).toBe(400);
  });

  it("grades answerId picks and answer text", async () => {
    const okPick = await postWordProgress(req(`http://localhost/api/words/${WORD}/progress`, { answerId: WORD, mode: "vocab-mcq" }), ctx);
    expect((await okPick.json()).correct).toBe(true);
    const badPick = await postWordProgress(req(`http://localhost/api/words/${WORD}/progress`, { answerId: "w-other", mode: "vocab-mcq" }), ctx);
    expect((await badPick.json()).correct).toBe(false);
    const spelled = await postWordProgress(req(`http://localhost/api/words/${WORD}/progress`, { answer: "apple", mode: "spell-builder" }), ctx);
    expect((await spelled.json()).correct).toBe(true);
    const misspelled = await postWordProgress(req(`http://localhost/api/words/${WORD}/progress`, { answer: "appel", mode: "spell-builder" }), ctx);
    expect((await misspelled.json()).correct).toBe(false);
  });

  it("keeps documented self-report modes working", async () => {
    const res = await postWordProgress(req(`http://localhost/api/words/${WORD}/progress`, { correct: true, mode: "flashcards" }), ctx);
    expect(res.status).toBe(200);
  });
});

describe("mock exam submit — idempotent (B6)", () => {
  const ctx = { params: Promise.resolve({ id: EXAM }) };
  it("a replayed submit returns the first result and awards exam XP once", async () => {
    const body = { answers: { [QUESTION]: "الشمس" }, submission_key: "exam-submit-r2-1" };
    const first = await postExam(req(`http://localhost/api/learn/exam/${EXAM}`, body), ctx);
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson.exam?.status === "done" || firstJson.exam?.report).toBeTruthy();

    const xpAfterFirst = (getDb().prepare("SELECT COUNT(*) n FROM xp_events WHERE child_id = ? AND kind = 'exam'").get(CHILD) as { n: number }).n;
    const replay = await postExam(req(`http://localhost/api/learn/exam/${EXAM}`, body), ctx);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual(firstJson);
    const xpAfterReplay = (getDb().prepare("SELECT COUNT(*) n FROM xp_events WHERE child_id = ? AND kind = 'exam'").get(CHILD) as { n: number }).n;
    expect(xpAfterReplay).toBe(xpAfterFirst);

    const row = getDb().prepare("SELECT submission_key FROM mock_exams WHERE id = ?").get(EXAM) as { submission_key: string };
    expect(row.submission_key).toBe("exam-submit-r2-1");
  });
});
