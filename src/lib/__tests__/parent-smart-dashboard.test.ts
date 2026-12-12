import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-smart-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { dayKey } from "../dates";
import {
  buildFocusPlan,
  getSmartDashboard,
  interleaveFocus,
  rankWeakFacts,
  rankWeakWords,
  recordFocusAnswer,
  timesOptions,
  weakTablesFromFacts,
  type WeakFactRow,
  type WeakWordRow,
} from "../parent-smart-dashboard";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

const NOW = "2026-12-08T09:00:00.000Z";

function word(partial: Partial<WeakWordRow>): WeakWordRow {
  return {
    id: "w",
    word: "word",
    meaning_ar: "معنى",
    emoji: "📝",
    folder_id: "f",
    mastery_level: 1,
    correct_count: 0,
    wrong_count: 1,
    next_review_at: null,
    recent_wrong: 0,
    ...partial,
  };
}

describe("rankWeakWords", () => {
  it("puts repeated recent mistakes and forgotten words first, drops mastered/no-mistake words", () => {
    const ranked = rankWeakWords(
      [
        word({ id: "mastered", word: "mastered", mastery_level: 5, wrong_count: 9 }),
        word({ id: "clean", word: "clean", wrong_count: 0 }),
        word({ id: "mild", word: "mild", wrong_count: 1, correct_count: 3, mastery_level: 3 }),
        word({ id: "recent", word: "recent", wrong_count: 2, recent_wrong: 2 }),
        word({
          id: "forgotten",
          word: "forgotten",
          wrong_count: 2,
          mastery_level: 3,
          next_review_at: "2026-12-01T00:00:00.000Z",
        }),
      ],
      NOW
    );
    expect(ranked.map((r) => r.id)).toEqual(["recent", "forgotten"]);
    expect(ranked[1].forgotten).toBe(true);
    expect(ranked[1].due).toBe(true);
  });
});

describe("rankWeakFacts / weakTablesFromFacts / timesOptions", () => {
  const facts: WeakFactRow[] = [
    { a: 7, b: 8, attempts: 5, wrong: 4, review_stage: 1, next_review_at: "2026-12-01T00:00:00.000Z" },
    { a: 7, b: 6, attempts: 4, wrong: 1, review_stage: 0, next_review_at: "" },
    { a: 3, b: 4, attempts: 6, wrong: 0, review_stage: 0, next_review_at: "" },
    { a: 9, b: 9, attempts: 2, wrong: 2, review_stage: 0, next_review_at: "" },
  ];

  it("ranks by mistakes then error rate and flags due facts", () => {
    const ranked = rankWeakFacts(facts, NOW);
    expect(ranked.map((f) => `${f.a}x${f.b}`)).toEqual(["7x8", "9x9", "7x6"]);
    expect(ranked[0]).toMatchObject({ answer: 56, errorRate: 80, due: true });
  });

  it("aggregates weakest tables with progress", () => {
    const tables = weakTablesFromFacts(facts, [
      { table_n: 7, mastered: 0, best_accuracy: 0.5 },
      { table_n: 9, mastered: 1, best_accuracy: 1 },
    ]);
    expect(tables[0]).toMatchObject({ table: 9, accuracy: 0, mastered: true });
    expect(tables[1]).toMatchObject({ table: 7, attempts: 9, wrong: 5, bestAccuracy: 50 });
  });

  it("builds 4 unique positive options containing the answer, deterministically", () => {
    const opts = timesOptions(7, 8);
    expect(opts).toHaveLength(4);
    expect(new Set(opts).size).toBe(4);
    expect(opts).toContain(56);
    expect(opts.every((o) => o > 0)).toBe(true);
    expect(timesOptions(7, 8)).toEqual(opts);
    expect(timesOptions(2, 2)).toContain(4);
  });
});

describe("interleaveFocus", () => {
  it("round-robins kinds and respects the cap", () => {
    const out = interleaveFocus(
      [
        [{ kind: "word", id: "w1" }, { kind: "word", id: "w2" }],
        [{ kind: "question", id: "q1" }],
        [{ kind: "times", id: "t1" }, { kind: "times", id: "t2" }],
      ],
      4
    );
    expect(out.map((i) => i.id)).toEqual(["w1", "q1", "t1", "w2"]);
  });
});

const CHILD = "child-smart-1";
const nowIso = new Date().toISOString();
const pastIso = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

beforeAll(() => {
  const db = getDb();
  db.prepare(
    "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, avatar, created_at) VALUES (?, 'parent-owner', 'حازم', 'الصف الرابع الابتدائي', '🦁', ?)"
  ).run(CHILD, nowIso);
  const folder = db.prepare(
    "INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  folder.run("subj-en", null, CHILD, "إنجليزي", "subject", "english", nowIso);
  folder.run("unit-1", "subj-en", CHILD, "الوحدة الأولى", "unit", "english", nowIso);
  folder.run("unit-2", "subj-en", CHILD, "الوحدة الثانية", "unit", "english", nowIso);

  const w = db.prepare(
    "INSERT OR IGNORE INTO vocab_words (id, folder_id, word, meaning_ar, emoji, created_at) VALUES (?, 'unit-1', ?, ?, '📝', ?)"
  );
  w.run("word-apple", "apple", "تفاحة", nowIso);
  w.run("word-book", "book", "كتاب", nowIso);
  w.run("word-cat", "cat", "قطة", nowIso);
  w.run("word-dog", "dog", "كلب", nowIso);

  // Touch lazy schemas (word_progress comes with db init; tt/item tables via dashboard call below).
  getSmartDashboard(CHILD);

  const wp = db.prepare(
    "INSERT OR REPLACE INTO word_progress (child_id, word_id, mastery_level, correct_count, wrong_count, next_review_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  wp.run(CHILD, "word-apple", 1, 0, 4, pastIso, nowIso);
  wp.run(CHILD, "word-book", 3, 5, 2, pastIso, nowIso);
  db.prepare(
    "INSERT INTO word_attempts (child_id, word_id, correct, mode, mastery_before, mastery_after, day, created_at) VALUES (?, 'word-apple', 0, 'test', 1, 1, ?, ?)"
  ).run(CHILD, dayKey(), nowIso);

  const q = db.prepare(
    "INSERT OR IGNORE INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, created_at) VALUES (?, ?, 'mcq', ?, ?, ?, '', ?)"
  );
  q.run("q-missed", "unit-1", "ما معنى apple؟", JSON.stringify(["تفاحة", "كتاب", "قطة"]), "تفاحة", nowIso);
  q.run("q-weak-unit", "unit-2", "سؤال من الوحدة الضعيفة؟", JSON.stringify(["أ", "ب", "ج"]), "أ", nowIso);
  q.run("q-corrupt", "unit-2", "سؤال تالف؟", JSON.stringify(["س", "ص"]), "غير موجود", nowIso);
  db.prepare(
    `INSERT OR REPLACE INTO item_reviews (child_id, item_type, item_id, ease, interval_days, reps, lapses, due_at, last_result, last_source, updated_at)
     VALUES (?, 'question', 'q-missed', 2.3, 0, 0, 3, ?, 0, 'quiz', ?)`
  ).run(CHILD, pastIso, nowIso);

  const fact = db.prepare(
    "INSERT OR REPLACE INTO tt_facts (child_id, a, b, attempts, wrong, review_stage, next_review_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  );
  fact.run(CHILD, 7, 8, 5, 4, 1, pastIso, nowIso);
  fact.run(CHILD, 6, 7, 3, 2, 0, "", nowIso);
  db.prepare(
    "INSERT OR REPLACE INTO tt_progress (child_id, table_n, steps_done, mastered, best_accuracy, best_avg_ms, mastered_at, updated_at) VALUES (?, 7, 2, 0, 0.5, 3000, '', ?)"
  ).run(CHILD, nowIso);
  db.prepare(
    "INSERT INTO tt_tests (child_id, kind, table_n, total, correct, avg_ms, passed, created_at) VALUES (?, 'table', 7, 12, 6, 3000, 0, ?)"
  ).run(CHILD, nowIso);

  const ses = db.prepare(
    "INSERT INTO practice_sessions (id, folder_id, child_id, mode, score, total, stars_earned, duration_sec, created_at) VALUES (?, ?, ?, 'quiz', ?, ?, 0, 600, ?)"
  );
  ses.run("ses-1", "unit-2", CHILD, 2, 10, nowIso);
  ses.run("ses-2", "unit-1", CHILD, 9, 10, nowIso);
  db.prepare("INSERT INTO xp_events (child_id, kind, xp, ref, day, created_at) VALUES (?, 'session', 40, 'ses-1', ?, ?)").run(
    CHILD,
    dayKey(),
    nowIso
  );
});

describe("getSmartDashboard (seeded DB)", () => {
  it("reports last-7-days activity, weak units/words/times per child", () => {
    const d = getSmartDashboard(CHILD)!;
    expect(d.child.name).toBe("حازم");
    expect(d.activity.sessions).toBe(2);
    expect(d.activity.timesTests).toBe(1);
    expect(d.activity.tests).toBe(1);
    expect(d.activity.xp).toBe(40);
    expect(d.activity.activeDays).toBeGreaterThanOrEqual(1);
    expect(d.activity.daily).toHaveLength(7);
    expect(d.weakUnits[0]).toMatchObject({ unit: "الوحدة الثانية", accuracy: 20 });
    expect(d.weakWords.map((w) => w.word)).toContain("apple");
    expect(d.weakWords.find((w) => w.word === "book")?.forgotten).toBe(true);
    expect(d.forgottenWords).toBe(1);
    expect(d.times.weakFacts[0]).toMatchObject({ a: 7, b: 8, answer: 56, wrong: 4, due: true });
    expect(d.times.weakTables[0].table).toBe(7);
    expect(d.focus.total).toBeGreaterThan(0);
    expect(d.focus.words).toBeGreaterThan(0);
    expect(d.focus.times).toBeGreaterThan(0);
  });

  it("returns null for an unknown child", () => {
    expect(getSmartDashboard("no-such-child")).toBeNull();
  });
});

describe("buildFocusPlan + recordFocusAnswer", () => {
  it("generates a mixed session from the weak points and skips corrupt questions", () => {
    const plan = buildFocusPlan(CHILD, undefined, undefined, [{ folderId: "unit-2" }]);
    const kinds = new Set(plan.items.map((i) => i.kind));
    expect(kinds).toEqual(new Set(["word", "question", "times"]));
    expect(plan.items.some((i) => i.id === "q-missed")).toBe(true);
    expect(plan.items.some((i) => i.id === "q-corrupt")).toBe(false);
    const times = plan.items.find((i) => i.kind === "times");
    expect(times && times.kind === "times" && times.options).toContain(56);
    const wordItem = plan.items.find((i) => i.kind === "word" && i.id === "word-apple");
    expect(wordItem && wordItem.kind === "word" && wordItem.options).toContain("تفاحة");
  });

  it("records answers into the existing progress tables", () => {
    const db = getDb();
    const before = db
      .prepare("SELECT wrong FROM tt_facts WHERE child_id = ? AND a = 7 AND b = 8")
      .get(CHILD) as { wrong: number };
    expect(recordFocusAnswer(CHILD, { kind: "times", id: "7x8", correct: false, a: 7, b: 8, given: 54 })).toEqual({ ok: true });
    const after = db
      .prepare("SELECT wrong FROM tt_facts WHERE child_id = ? AND a = 7 AND b = 8")
      .get(CHILD) as { wrong: number };
    expect(after.wrong).toBe(before.wrong + 1);

    expect(recordFocusAnswer(CHILD, { kind: "word", id: "word-apple", correct: false })).toEqual({ ok: true });
    const wp = db
      .prepare("SELECT wrong_count FROM word_progress WHERE child_id = ? AND word_id = 'word-apple'")
      .get(CHILD) as { wrong_count: number };
    expect(wp.wrong_count).toBe(5);

    expect(recordFocusAnswer(CHILD, { kind: "question", id: "q-missed", correct: true })).toEqual({ ok: true });
    const ir = db
      .prepare("SELECT last_result FROM item_reviews WHERE child_id = ? AND item_id = 'q-missed'")
      .get(CHILD) as { last_result: number };
    expect(ir.last_result).toBe(1);

    expect(recordFocusAnswer(CHILD, { kind: "times", id: "x", correct: false, a: 99, b: 99, given: 1 }).ok).toBe(false);
  });
});
