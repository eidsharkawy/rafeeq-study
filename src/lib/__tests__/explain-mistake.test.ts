import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-explain-mistake-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import {
  buildExplainPrompt,
  fallbackExplanation,
  levelBandForGrade,
  oneSentence,
  sanitizeGeneratedExplanation,
  timesExplanation,
} from "../explain-mistake-core";
import { ensureExplainMistakeSchema, explainMistake } from "../explain-mistake";
import { ensureLearningSchema } from "../learning";
import { ensureParentQuizzesSchema } from "../parent-quizzes";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

ensureLearningSchema();
ensureParentQuizzesSchema();
ensureExplainMistakeSchema();
const db = getDb();
const now = new Date().toISOString();

const HAZEM = "ch-explain-hazem";
const HUDHAIFA = "ch-explain-hudhaifa";
const STRANGER = "ch-explain-stranger";
db.prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'parent-owner', 'حازم', 'الصف الثاني الإعدادي', ?)").run(HAZEM, now);
db.prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'parent-owner', 'حذيفة', 'الصف الرابع الابتدائي', ?)").run(HUDHAIFA, now);
db.prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'parent-other', 'غريب', 'الصف الثاني الإعدادي', ?)").run(STRANGER, now);

function folder(id: string, owner: string) {
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES (?, NULL, ?, ?, 'unit', 'science', ?)"
  ).run(id, owner, id, now);
}
folder("explain-m2", "lib:m2");
folder("explain-p4", "lib:p4");

function question(id: string, folderId: string, prompt: string, correct: string, wrong: string[], explanation: string) {
  db.prepare(
    `INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, created_at)
     VALUES (?, ?, 'mcq', ?, ?, ?, ?, ?)`
  ).run(id, folderId, prompt, JSON.stringify([correct, ...wrong]), correct, explanation, now);
}
// Stored explanation (multi-sentence: must be normalized to one).
question("q-stored", "explain-m2", "ما وحدة قياس القوة؟", "النيوتن", ["الجول", "الواط"], "القوة بتتقاس بالنيوتن. الجول وحدة الشغل والطاقة.");
// No stored explanation: generation + cache path.
question("q-gen", "explain-m2", "أي عضو يضخ الدم؟", "القلب", ["الكبد", "الرئة"], "");
question("q-gen-p4", "explain-p4", "ما عاصمة مصر؟", "القاهرة", ["الجيزة", "الإسكندرية"], "");
// Shared question id reachable by both bands? Libraries differ, so use the
// foundation library for the level-band cache separation check.
folder("explain-foundation", "lib:foundation");
question("q-band", "explain-foundation", "ما ناتج ٢ + ٢؟", "٤", ["٣", "٥"], "");

db.prepare(
  `INSERT INTO vocab_words (id, folder_id, word, meaning_ar, created_at) VALUES ('w-apple', 'explain-p4', 'apple', 'تفاحة', ?)`
).run(now);

describe("one-sentence normalization", () => {
  it("keeps the first sentence only", () => {
    expect(oneSentence("القوة بتتقاس بالنيوتن. الجول وحدة الشغل.")).toBe("القوة بتتقاس بالنيوتن.");
    expect(oneSentence("  **الإجابة** هي القلب؟ لأن القلب يضخ الدم.")).toContain("؟");
    expect(oneSentence("")).toBe("");
    expect(oneSentence("من غير نقطة في الآخر")).toBe("من غير نقطة في الآخر.");
  });
  it("does not split on a decimal point", () => {
    expect(oneSentence("الكثافة ٢.٥ تقريبًا. وده تقريب.")).toBe("الكثافة ٢.٥ تقريبًا.");
  });
  it("caps very long text at a word boundary", () => {
    const long = "كلمة ".repeat(120).trim();
    const out = oneSentence(long);
    expect(out.length).toBeLessThanOrEqual(241);
    expect(out.endsWith(".")).toBe(true);
  });
  it("rejects generated text that mentions AI or is too short", () => {
    expect(sanitizeGeneratedExplanation("كذكاء اصطناعي أقول إن القلب يضخ الدم.")).toBe("");
    expect(sanitizeGeneratedExplanation("تمام.")).toBe("");
    expect(sanitizeGeneratedExplanation("القلب هو اللي بيضخ الدم في الجسم كله. جملة تانية.")).toBe(
      "القلب هو اللي بيضخ الدم في الجسم كله."
    );
  });
});

describe("level band + prompt", () => {
  it("maps Hazem (2nd prep) and Hudhaifa (4th primary) to different bands", () => {
    expect(levelBandForGrade("الصف الثاني الإعدادي")).toBe("prep");
    expect(levelBandForGrade("الصف الرابع الابتدائي")).toBe("primary");
    expect(levelBandForGrade("")).toBe("other");
  });
  it("prompt is strict, one sentence, and carries no personal data", () => {
    const prompt = buildExplainPrompt({
      prompt: "أي عضو يضخ الدم؟",
      options: ["القلب", "الكبد"],
      chosen: "الكبد",
      correctAnswer: "القلب",
      levelBand: "prep",
    });
    expect(prompt).toContain("جملة عربية واحدة فقط");
    expect(prompt).toContain("ما تذكرش الذكاء الاصطناعي");
    expect(prompt).toContain("القلب");
    expect(prompt).not.toContain("حازم");
    expect(prompt).not.toContain("حذيفة");
  });
  it("fallback only restates the correct answer", () => {
    expect(fallbackExplanation("القلب")).toContain("«القلب»");
    expect(timesExplanation(3, 4)).toBe("3 × 4 = 12، لأنها 4 + 4 + 4.");
  });
});

describe("explainMistake service (AI mocked, no quota spent)", () => {
  it("prefers the stored explanation, normalized, without calling AI", async () => {
    let calls = 0;
    const res = await explainMistake(
      HAZEM,
      { kind: "question", id: "q-stored", chosen: "الجول" },
      { generate: async () => { calls++; return "شرح مولّد."; } }
    );
    expect(res).toEqual({ ok: true, explanation: "القوة بتتقاس بالنيوتن.", source: "stored" });
    expect(calls).toBe(0);
  });

  it("generates once, then serves the cache; wrong choice is part of the key", async () => {
    const prompts: string[] = [];
    const generate = async (prompt: string) => {
      prompts.push(prompt);
      return prompt.includes("إجابة الطالب الغلط: الكبد")
        ? "القلب هو اللي بيضخ الدم، أما الكبد فبينقّي الجسم من السموم."
        : "القلب هو اللي بيضخ الدم، أما الرئة فمسؤولة عن التنفس.";
    };
    const first = await explainMistake(HAZEM, { kind: "question", id: "q-gen", chosen: "الكبد" }, { generate });
    expect(first.ok && first.source).toBe("gemini");
    expect(first.ok && first.explanation).toContain("الكبد");

    const second = await explainMistake(HAZEM, { kind: "question", id: "q-gen", chosen: "الكبد" }, { generate });
    expect(second.ok && second.source).toBe("cache");
    expect(second.ok && first.ok && second.explanation).toBe(first.ok ? first.explanation : "");
    expect(prompts).toHaveLength(1);

    // A different wrong choice is a different explanation (cache miss).
    const other = await explainMistake(HAZEM, { kind: "question", id: "q-gen", chosen: "الرئة" }, { generate });
    expect(other.ok && other.source).toBe("gemini");
    expect(other.ok && other.explanation).toContain("الرئة");
    expect(prompts).toHaveLength(2);
  });

  it("level band separates cache entries for the same question + wrong choice", async () => {
    const bands: string[] = [];
    const generate = async (prompt: string) => {
      bands.push(prompt.includes("الابتدائية") ? "primary" : "prep");
      return "٢ + ٢ = ٤، لأننا بنعد اتنين وبعدهم اتنين كمان.";
    };
    const prep = await explainMistake(HAZEM, { kind: "question", id: "q-band", chosen: "٣" }, { generate });
    const primary = await explainMistake(HUDHAIFA, { kind: "question", id: "q-band", chosen: "٣" }, { generate });
    expect(prep.ok && prep.source).toBe("gemini");
    expect(primary.ok && primary.source).toBe("gemini"); // not a cache hit across bands
    expect(bands).toEqual(["prep", "primary"]);
    const rows = db
      .prepare("SELECT level_band FROM mistake_explanations WHERE question_ref = 'question:q-band' ORDER BY level_band")
      .all() as Array<{ level_band: string }>;
    expect(rows.map((r) => r.level_band)).toEqual(["prep", "primary"]);
  });

  it("AI failure / unavailable falls back deterministically and is not cached", async () => {
    const res = await explainMistake(
      HUDHAIFA,
      { kind: "question", id: "q-gen-p4", chosen: "الجيزة" },
      { generate: async () => { throw new Error("quota"); } }
    );
    expect(res.ok && res.source).toBe("fallback");
    expect(res.ok && res.explanation).toContain("«القاهرة»");
    const cached = db
      .prepare("SELECT COUNT(*) AS c FROM mistake_explanations WHERE question_ref = 'question:q-gen-p4'")
      .get() as { c: number };
    expect(cached.c).toBe(0);
    // Next attempt can still generate for real.
    const retry = await explainMistake(
      HUDHAIFA,
      { kind: "question", id: "q-gen-p4", chosen: "الجيزة" },
      { generate: async () => "القاهرة هي عاصمة مصر، أما الجيزة فمدينة جنبها فيها الأهرامات." }
    );
    expect(retry.ok && retry.source).toBe("gemini");
  });

  it("no pre-answer leakage: correct or empty choice gets nothing", async () => {
    const generate = async () => "شرح لا يجب أن يظهر أبدًا هنا.";
    expect(await explainMistake(HAZEM, { kind: "question", id: "q-gen", chosen: "القلب" }, { generate }))
      .toEqual({ ok: false, code: "not_wrong" });
    expect(await explainMistake(HAZEM, { kind: "question", id: "q-gen", chosen: "  " }, { generate }))
      .toEqual({ ok: false, code: "invalid" });
    expect(await explainMistake(HAZEM, { kind: "times", a: 3, b: 4, chosen: "12" }))
      .toEqual({ ok: false, code: "not_wrong" });
  });

  it("forbids questions the child cannot see", async () => {
    expect(await explainMistake(HUDHAIFA, { kind: "question", id: "q-stored", chosen: "الجول" }))
      .toEqual({ ok: false, code: "forbidden" });
    expect(await explainMistake("no-such-child", { kind: "question", id: "q-stored", chosen: "الجول" }))
      .toEqual({ ok: false, code: "forbidden" });
    // A different-grade library word is not visible either.
    expect(await explainMistake(STRANGER, { kind: "word", id: "w-apple", chosen: "موزة" }))
      .toEqual({ ok: false, code: "forbidden" });
  });

  it("refuses a question inside an unsubmitted mock exam, serves it after", async () => {
    db.prepare(
      `INSERT INTO mock_exams (id, child_id, subject_folder_id, title, question_ids_json, time_limit_sec, status, started_at)
       VALUES ('exam-explain', ?, 'explain-m2', 'امتحان', ?, 600, 'active', ?)`
    ).run(HAZEM, JSON.stringify([{ id: "q-stored", unit: "u" }]), now);
    expect(await explainMistake(HAZEM, { kind: "question", id: "q-stored", chosen: "الجول" }))
      .toEqual({ ok: false, code: "active_assessment" });
    db.prepare("UPDATE mock_exams SET status = 'done' WHERE id = 'exam-explain'").run();
    const after = await explainMistake(HAZEM, { kind: "question", id: "q-stored", chosen: "الجول" });
    expect(after.ok && after.source).toBe("stored");
  });

  it("word + times explanations come from stored data, verified wrong first", async () => {
    const word = await explainMistake(HUDHAIFA, { kind: "word", id: "w-apple", chosen: "موزة" });
    expect(word).toEqual({
      ok: true,
      explanation: "كلمة «apple» معناها «تفاحة»، فدي هي الإجابة الصحيحة.",
      source: "stored",
    });
    expect(await explainMistake(HUDHAIFA, { kind: "word", id: "w-apple", chosen: "تفاحة" }))
      .toEqual({ ok: false, code: "not_wrong" });
    const spell = await explainMistake(HUDHAIFA, { kind: "word", id: "w-apple", chosen: "appel", direction: "ar_to_en" });
    expect(spell.ok).toBe(true);
    const times = await explainMistake(HUDHAIFA, { kind: "times", a: 3, b: 4, chosen: "11" });
    expect(times).toEqual({ ok: true, explanation: "3 × 4 = 12، لأنها 4 + 4 + 4.", source: "stored" });
  });

  it("parent-quiz questions explain only after the assignment is submitted", async () => {
    db.prepare(
      `INSERT INTO parent_quizzes (id, parent_id, title, created_at) VALUES ('pq-explain', 'parent-owner', 'اختبار', ?)`
    ).run(now);
    db.prepare(
      `INSERT INTO parent_quiz_questions (id, quiz_id, prompt, options_json, correct_answer, explanation_ar)
       VALUES ('pqq-1', 'pq-explain', 'ما لون السماء؟', ?, 'أزرق', '')`
    ).run(JSON.stringify(["أزرق", "أخضر"]));
    db.prepare(
      `INSERT INTO parent_quiz_assignments (id, quiz_id, child_id, status, assigned_at)
       VALUES ('pqa-1', 'pq-explain', ?, 'pending', ?)`
    ).run(HAZEM, now);
    const generate = async () => "لون السماء أزرق في النهار الصافي، مش أخضر.";
    expect(await explainMistake(HAZEM, { kind: "parent_quiz_question", id: "pqq-1", chosen: "أخضر" }, { generate }))
      .toEqual({ ok: false, code: "active_assessment" });
    db.prepare("UPDATE parent_quiz_assignments SET status = 'done' WHERE id = 'pqa-1'").run();
    const done = await explainMistake(HAZEM, { kind: "parent_quiz_question", id: "pqq-1", chosen: "أخضر" }, { generate });
    expect(done.ok && done.source).toBe("gemini");
    expect(await explainMistake(HUDHAIFA, { kind: "parent_quiz_question", id: "pqq-1", chosen: "أخضر" }, { generate }))
      .toEqual({ ok: false, code: "forbidden" });
  });
});
