import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file (getDb is lazy).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-reports-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import { lookupReportedItem } from "../content-reports";
import { resolveReportTarget } from "../content-reports-core";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient file lock
  }
});

beforeAll(() => {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO folders (id, child_id, name, kind, subject_type, created_at) VALUES ('fld-r1', 'kid-r', 'رياضيات', 'unit', 'math', ?)"
  ).run(now);
  db.prepare(
    "INSERT INTO study_cards (id, folder_id, front, back, created_at) VALUES ('c-aaa-1', 'fld-r1', 'نصف القطر؟', 'يساوي نصف طول القطر', ?)"
  ).run(now);
  db.prepare(
    "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, created_at) VALUES ('q-bbb-2', 'fld-r1', 'mcq', 'كم نصف العشرة؟', '[\"5\",\"2\"]', '5', ?)"
  ).run(now);
  db.prepare(
    "INSERT INTO vocab_words (id, folder_id, word, meaning_ar, created_at) VALUES ('w-ccc-3', 'fld-r1', 'radius', 'نصف القطر', ?)"
  ).run(now);
});

describe("resolveReportTarget", () => {
  it("resolves subject-game synthetic ids to the real item", () => {
    expect(resolveReportTarget("word", "card:c-aaa-1")).toEqual({ itemType: "card", itemId: "c-aaa-1" });
    expect(resolveReportTarget("word", "q:q-bbb-2")).toEqual({ itemType: "question", itemId: "q-bbb-2" });
    expect(resolveReportTarget("word", "w:w-ccc-3")).toEqual({ itemType: "word", itemId: "w-ccc-3" });
  });

  it("resolves smart-quiz synthetic ids to the real word/card", () => {
    expect(resolveReportTarget("question", "synth-w-ena-w-ccc-3-0")).toEqual({ itemType: "word", itemId: "w-ccc-3" });
    expect(resolveReportTarget("question", "synth-w-tf-w-ccc-3-12")).toEqual({ itemType: "word", itemId: "w-ccc-3" });
    expect(resolveReportTarget("question", "synth-c-mcq-c-aaa-1-2")).toEqual({ itemType: "card", itemId: "c-aaa-1" });
    expect(resolveReportTarget("question", "synth-c-tf-c-aaa-1-5")).toEqual({ itemType: "card", itemId: "c-aaa-1" });
  });

  it("leaves real ids untouched", () => {
    expect(resolveReportTarget("word", "w-ccc-3")).toEqual({ itemType: "word", itemId: "w-ccc-3" });
    expect(resolveReportTarget("summary", "fld-r1")).toEqual({ itemType: "summary", itemId: "fld-r1" });
  });
});

describe("lookupReportedItem", () => {
  it("finds every real item type", () => {
    expect(lookupReportedItem("card", "c-aaa-1")?.type).toBe("card");
    expect(lookupReportedItem("question", "q-bbb-2")?.type).toBe("question");
    expect(lookupReportedItem("word", "w-ccc-3")?.type).toBe("word");
    expect(lookupReportedItem("summary", "fld-r1")?.type).toBe("summary");
  });

  it("finds synthetic game ids instead of 404 (the reported bug)", () => {
    const fromCard = lookupReportedItem("word", "card:c-aaa-1");
    expect(fromCard).toMatchObject({ type: "card", id: "c-aaa-1", folderId: "fld-r1" });
    expect(fromCard?.text).toContain("يساوي نصف طول القطر");

    const fromQuestion = lookupReportedItem("word", "q:q-bbb-2");
    expect(fromQuestion).toMatchObject({ type: "question", id: "q-bbb-2" });

    const synthWord = lookupReportedItem("question", "synth-w-aen-w-ccc-3-1");
    expect(synthWord).toMatchObject({ type: "word", id: "w-ccc-3" });

    const synthCard = lookupReportedItem("question", "synth-c-mcq-c-aaa-1-0");
    expect(synthCard).toMatchObject({ type: "card", id: "c-aaa-1" });
  });

  it("tolerates a mislabelled type for a real id", () => {
    expect(lookupReportedItem("word", "c-aaa-1")?.type).toBe("card");
    expect(lookupReportedItem("card", "q-bbb-2")?.type).toBe("question");
  });

  it("still returns null for a truly missing item", () => {
    expect(lookupReportedItem("word", "card:nope")).toBeNull();
    expect(lookupReportedItem("question", "synth-w-ena-nope-0")).toBeNull();
  });
});
