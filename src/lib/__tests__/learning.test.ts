import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file. getDb() is lazy, so setting the
// path here (before any gamification/learning call) is enough.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-learning-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { dayKey } from "../dates";
import { getDb, closeDb } from "../db";
import {
  buildDailyReview,
  descendantsOf,
  ensureLearningSchema,
  getSpacedReviewOutlook,
  parseOptions,
  recordDailyAnswer,
  recordItemReview,
  seededRandom,
  shuffle,
  submitMockExam,
  placeholders,
  type FolderRow,
} from "../learning";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

interface ItemReviewRow {
  ease: number;
  interval_days: number;
  reps: number;
  lapses: number;
  due_at: string;
  last_result: number;
  last_source: string;
}

function readReview(childId: string, itemId: string): ItemReviewRow {
  const row = getDb()
    .prepare(
      "SELECT ease, interval_days, reps, lapses, due_at, last_result, last_source FROM item_reviews WHERE child_id = ? AND item_type = 'question' AND item_id = ?",
    )
    .get(childId, itemId) as ItemReviewRow | undefined;
  if (!row) throw new Error(`no item_review row for ${childId}/${itemId}`);
  return row;
}

function folder(overrides: Partial<FolderRow> & { id: string }): FolderRow {
  return {
    parent_id: null,
    child_id: "child-1",
    name: "folder",
    kind: "subject",
    subject_type: "english",
    color: "#2457A7",
    sort_order: 0,
    created_at: "",
    ...overrides,
  };
}

describe("parseOptions", () => {
  it("parses a JSON array of options", () => {
    expect(parseOptions('["تفاحة","موز"]')).toEqual(["تفاحة", "موز"]);
  });

  it("stringifies non-string values", () => {
    expect(parseOptions("[1, true, null]")).toEqual(["1", "true", "null"]);
  });

  it("returns an empty list for invalid JSON or non-array JSON", () => {
    expect(parseOptions("not json")).toEqual([]);
    expect(parseOptions("")).toEqual([]);
    expect(parseOptions('{"a":1}')).toEqual([]);
    expect(parseOptions('"just a string"')).toEqual([]);
    expect(parseOptions("[]")).toEqual([]);
  });
});

describe("shuffle", () => {
  it("returns the same items in a new array without mutating the input", () => {
    const input = [1, 2, 3, 4, 5];
    const out = shuffle(input, seededRandom("seed-1"));
    expect([...out].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    expect(out).not.toBe(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });

  it("is deterministic for the same seed", () => {
    const list = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(shuffle(list, seededRandom("seed-1"))).toEqual(shuffle(list, seededRandom("seed-1")));
  });
});

describe("seededRandom", () => {
  it("produces the same sequence for the same seed", () => {
    const a = seededRandom("abc");
    const b = seededRandom("abc");
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it("produces different values for different seeds", () => {
    expect(seededRandom("a")()).not.toBe(seededRandom("b")());
  });

  it("produces values in [0, 1)", () => {
    const rand = seededRandom("range");
    for (let i = 0; i < 100; i++) {
      const v = rand();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("descendantsOf", () => {
  it("returns the root and all descendants breadth-first", () => {
    const folders = [
      folder({ id: "a" }),
      folder({ id: "b", parent_id: "a" }),
      folder({ id: "c", parent_id: "b" }),
      folder({ id: "d" }),
    ];
    expect(descendantsOf("a", folders)).toEqual(["a", "b", "c"]);
    expect(descendantsOf("d", folders)).toEqual(["d"]);
  });

  it("returns just the root when it has no children", () => {
    expect(descendantsOf("missing", [folder({ id: "a" })])).toEqual(["missing"]);
  });

  it("terminates on a parent cycle instead of looping forever", () => {
    const folders = [
      folder({ id: "a", parent_id: "b" }),
      folder({ id: "b", parent_id: "a" }),
    ];
    expect(descendantsOf("a", folders)).toEqual(["a", "b"]);
  });
});

describe("placeholders", () => {
  it("builds comma-separated question marks", () => {
    expect(placeholders(0)).toBe("");
    expect(placeholders(1)).toBe("?");
    expect(placeholders(3)).toBe("?,?,?");
  });
});

describe("submitMockExam skips corrupt questions at grading", () => {
  const childId = "child-exam";
  ensureLearningSchema();
  const db = getDb();

  db.prepare(
    "INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'parent-1', 'Kid', '4', ?)",
  ).run(childId, new Date().toISOString());
  db.prepare(
    "INSERT INTO folders (id, child_id, name, kind, subject_type, created_at) VALUES ('folder-1', ?, 'Math', 'subject', 'math', ?)",
  ).run(childId, new Date().toISOString());

  const seedQuestion = (
    id: string,
    options: string[],
    correct: string,
  ) => {
    db.prepare(
      `INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, created_at)
       VALUES (?, 'folder-1', 'mcq', ?, ?, ?, ?)`,
    ).run(id, `Q ${id}`, JSON.stringify(options), correct, new Date().toISOString());
  };
  seedQuestion("mq-q1", ["أ", "ب"], "أ");
  // Corrupt: correct answer "ج" is not among the options — never shown.
  seedQuestion("mq-q2", ["أ", "ب"], "ج");
  seedQuestion("mq-q3", ["س", "ص"], "ص");

  db.prepare(
    `INSERT INTO mock_exams
       (id, child_id, subject_folder_id, title, unit_ids_json, question_ids_json, time_limit_sec, status, started_at)
     VALUES ('exam-1', ?, 'folder-1', 'Exam',
       '[{"id":"u1","name":"الوحدة ١"}]',
       '[{"id":"mq-q1","unit":"u1"},{"id":"mq-q2","unit":"u1"},{"id":"mq-q3","unit":"u1"}]',
       600, 'active', ?)`,
  ).run(childId, new Date(Date.now() - 60_000).toISOString());

  const hasReview = (itemId: string): boolean => {
    const row = db
      .prepare(
        "SELECT 1 AS x FROM item_reviews WHERE child_id = ? AND item_type = 'question' AND item_id = ?",
      )
      .get(childId, itemId) as { x: number } | undefined;
    return Boolean(row);
  };

  it("scores only the questions the child saw (1 of 2, not 1 of 3)", () => {
    const warn = console.warn;
    console.warn = () => {};
    let res: ReturnType<typeof submitMockExam>;
    try {
      res = submitMockExam(childId, "exam-1", {
        "mq-q1": "أ",
        "mq-q2": "أ",
        "mq-q3": "خطأ",
      });
    } finally {
      console.warn = warn;
    }
    expect("exam" in res && res.exam).toBeTruthy();
    const done = (res as { exam: {
      score: number;
      total: number;
      report: {
        pct: number;
        wrong: Array<{ id: string }>;
        units: Array<{ id: string; name: string; correct: number; total: number; pct: number; weak: boolean }>;
      };
    } }).exam;
    expect(done.score).toBe(1);
    expect(done.total).toBe(2);
    expect(done.report.pct).toBe(50);
    expect(done.report.wrong.map((w) => w.id)).toEqual(["mq-q3"]);
    expect(done.report.units).toEqual([
      { id: "u1", name: "الوحدة ١", correct: 1, total: 2, pct: 50, weak: true },
    ]);
    const stored = db
      .prepare("SELECT score, total, status FROM mock_exams WHERE id = 'exam-1'")
      .get() as { score: number; total: number; status: string };
    expect(stored.status).toBe("done");
    expect(stored.score).toBe(1);
    expect(stored.total).toBe(2);
  });

  it("records reviews only for the graded questions", () => {
    expect(hasReview("mq-q1")).toBe(true);
    expect(hasReview("mq-q3")).toBe(true);
    expect(hasReview("mq-q2")).toBe(false);
  });
});

describe("recordItemReview (spaced-repetition ladder)", () => {
  const childId = "child-sm2";

  it("schedules a first correct answer in 3 days", () => {
    const before = Date.now();
    recordItemReview(childId, "question", "item-first", true, "quiz");
    const row = readReview(childId, "item-first");
    expect(row.reps).toBe(1);
    expect(row.interval_days).toBe(3);
    expect(row.lapses).toBe(0);
    expect(row.ease).toBeCloseTo(2.55, 10);
    expect(row.last_result).toBe(1);
    expect(row.last_source).toBe("quiz");
    const due = Date.parse(row.due_at);
    expect(due).toBeGreaterThanOrEqual(before + 71 * 60 * 60 * 1000);
    expect(due).toBeLessThanOrEqual(before + 73 * 60 * 60 * 1000);
  });

  it("grows the interval on repeated correct answers (3, 7, 14 days)", () => {
    recordItemReview(childId, "question", "item-grow", true, "quiz");
    recordItemReview(childId, "question", "item-grow", true, "quiz");
    let row = readReview(childId, "item-grow");
    expect(row.reps).toBe(2);
    expect(row.interval_days).toBe(7);
    expect(row.ease).toBeCloseTo(2.6, 10);

    recordItemReview(childId, "question", "item-grow", true, "quiz");
    row = readReview(childId, "item-grow");
    expect(row.reps).toBe(3);
    expect(row.interval_days).toBe(14);
    expect(row.ease).toBeCloseTo(2.65, 10);
  });

  it("resets reps on a wrong answer and brings the item back tomorrow", () => {
    recordItemReview(childId, "question", "item-wrong", true, "quiz");
    const before = Date.now();
    recordItemReview(childId, "question", "item-wrong", false, "quiz");
    const row = readReview(childId, "item-wrong");
    expect(row.reps).toBe(0);
    expect(row.lapses).toBe(1);
    expect(row.interval_days).toBe(1);
    expect(row.ease).toBeCloseTo(2.35, 10);
    expect(row.last_result).toBe(0);
    expect(dayKey(new Date(row.due_at))).toBe(dayKey(before + 24 * 60 * 60 * 1000));
  });

  it("brings a wrong daily-review answer back tomorrow at 04:00 Riyadh time", () => {
    recordItemReview(childId, "question", "item-daily", false, "daily");
    const row = readReview(childId, "item-daily");
    expect(row.reps).toBe(0);
    expect(row.lapses).toBe(1);
    expect(dayKey(new Date(row.due_at))).toBe(dayKey(Date.now() + 24 * 60 * 60 * 1000));
  });

  it("never drops ease below the 1.3 floor", () => {
    for (let i = 0; i < 10; i++) {
      recordItemReview(childId, "question", "item-floor", false, "quiz");
    }
    const row = readReview(childId, "item-floor");
    expect(row.ease).toBeCloseTo(1.3, 10);
    expect(row.lapses).toBe(10);
  });

  it("caps the interval at 120 days", () => {
    for (let i = 0; i < 10; i++) {
      recordItemReview(childId, "question", "item-cap", true, "quiz");
    }
    const row = readReview(childId, "item-cap");
    expect(row.interval_days).toBe(120);
    expect(row.ease).toBeCloseTo(3, 10);
  });
});

describe("spaced repetition sequence + daily review times facts", () => {
  it("wrong -> tomorrow, correct -> 3 days, correct -> a week, wrong after progress -> tomorrow again", () => {
    const childId = "child-ladder";
    recordItemReview(childId, "question", "ladder-1", false, "quiz");
    let row = readReview(childId, "ladder-1");
    expect(row.interval_days).toBe(1);
    expect(dayKey(new Date(row.due_at))).toBe(dayKey(Date.now() + 24 * 60 * 60 * 1000));

    recordItemReview(childId, "question", "ladder-1", true, "daily");
    row = readReview(childId, "ladder-1");
    expect(row.interval_days).toBe(3);

    recordItemReview(childId, "question", "ladder-1", true, "daily");
    row = readReview(childId, "ladder-1");
    expect(row.interval_days).toBe(7);
    expect(row.reps).toBe(2);

    recordItemReview(childId, "question", "ladder-1", false, "daily");
    row = readReview(childId, "ladder-1");
    expect(row.interval_days).toBe(1);
    expect(row.reps).toBe(0);
    expect(row.lapses).toBe(2);
    expect(dayKey(new Date(row.due_at))).toBe(dayKey(Date.now() + 24 * 60 * 60 * 1000));
  });

  it("due times facts appear in the daily review and advance on a correct answer", () => {
    const childId = "child-daily-times";
    ensureLearningSchema();
    // Touch the times schema, then seed a fact that is due today.
    buildDailyReview(childId);
    const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    getDb()
      .prepare(
        "INSERT OR REPLACE INTO tt_facts (child_id, a, b, attempts, wrong, review_stage, next_review_at, last_seen_at) VALUES (?, 7, 8, 3, 2, 1, ?, ?)"
      )
      .run(childId, past, past);

    const items = buildDailyReview(childId);
    const fact = items.find((i) => i.kind === "times");
    expect(fact).toMatchObject({ kind: "times", id: "7x8", a: 7, b: 8, correct_answer: 56, reason: "wrong" });
    if (fact?.kind === "times") expect(fact.options).toContain(56);

    expect(getSpacedReviewOutlook(childId).dueToday).toBe(1);
    expect(recordDailyAnswer(childId, "times", "7x8", true)).toBe(true);
    const row = getDb()
      .prepare("SELECT review_stage, next_review_at FROM tt_facts WHERE child_id = ? AND a = 7 AND b = 8")
      .get(childId) as { review_stage: number; next_review_at: string };
    expect(row.review_stage).toBe(2);
    const dueInDays = (Date.parse(row.next_review_at) - Date.now()) / (24 * 60 * 60 * 1000);
    expect(dueInDays).toBeGreaterThan(2.9);
    expect(dueInDays).toBeLessThan(3.1);
    // Answered today: it no longer shows in today's session, and counts as due this week.
    expect(buildDailyReview(childId).some((i) => i.kind === "times")).toBe(false);
    const outlook = getSpacedReviewOutlook(childId);
    expect(outlook.dueToday).toBe(0);
    expect(outlook.dueThisWeek).toBe(1);
    expect(recordDailyAnswer(childId, "times", "bogus", true)).toBe(false);
  });
});
