import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-words-of-the-day-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { ensureFinalsSchema } from "../finals-revision";
import {
  isFriday,
  nextReviewDay,
  pickCurrentUnit,
  selectWordsOfDay,
  type CandidateWord,
  type UnitSignal,
} from "../words-of-the-day-core";
import {
  ensureWordsOfDaySchema,
  getWordsOfDay,
  getWordsOfDayForParent,
  markWordOfDayLearned,
} from "../words-of-the-day";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

// Riyadh noon: 2026-12-12 Sat, 12-13 Sun, 12-17 Thu, 12-18 Fri, 12-19 Sat.
const at = (day: string, time = "12:00:00") => Date.parse(`${day}T${time}+03:00`);

const unit = (partial: Partial<UnitSignal> & { id: string; sequence: number }): UnitSignal => ({
  name: partial.id,
  totalWords: 100,
  unseenWords: 50,
  seenWords: 0,
  lastAttemptDay: null,
  finalsFocusRank: null,
  ...partial,
});

const cand = (partial: Partial<CandidateWord> & { id: string }): CandidateWord => ({
  word: partial.id,
  unitId: "u1",
  unitSequence: 0,
  sourcePage: 1,
  difficulty: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  mastery: 0,
  correct: 0,
  wrong: 0,
  known: false,
  previouslyAssigned: false,
  lastAssignedDay: null,
  knownText: false,
  ...partial,
});

describe("words-of-the-day calendar (Sat-Thu, Friday free, Riyadh)", () => {
  it("Friday has no words; Thursday's review skips Friday to Saturday", () => {
    expect(isFriday("2026-12-18")).toBe(true);
    expect(isFriday("2026-12-17")).toBe(false);
    expect(isFriday("2026-12-19")).toBe(false);
    expect(nextReviewDay("2026-12-12")).toBe("2026-12-13"); // Sat -> Sun
    expect(nextReviewDay("2026-12-16")).toBe("2026-12-17"); // Wed -> Thu
    expect(nextReviewDay("2026-12-17")).toBe("2026-12-19"); // Thu -> Sat (Fri skipped)
  });
});

describe("current-unit determination", () => {
  const today = "2026-12-12";
  it("finals focus wins while the plan runs, first focus unit with unseen words", () => {
    const pick = pickCurrentUnit(
      [
        unit({ id: "u1", sequence: 0, seenWords: 80, unseenWords: 20, finalsFocusRank: 1 }),
        unit({ id: "u5", sequence: 4, seenWords: 40, unseenWords: 60, finalsFocusRank: 0, lastAttemptDay: "2026-12-10" }),
        unit({ id: "u6", sequence: 5, seenWords: 30, unseenWords: 70, lastAttemptDay: "2026-12-11" }),
      ],
      today
    );
    expect(pick).toMatchObject({ source: "finals-focus" });
    expect(pick!.unit.id).toBe("u5");
  });

  it("exhausted focus unit falls through to the next focus unit", () => {
    const pick = pickCurrentUnit(
      [
        unit({ id: "u5", sequence: 4, unseenWords: 0, finalsFocusRank: 0 }),
        unit({ id: "u1", sequence: 0, unseenWords: 10, finalsFocusRank: 1 }),
      ],
      today
    );
    expect(pick!.unit.id).toBe("u1");
  });

  it("without finals: furthest unit with real recent progress is the frontier", () => {
    const pick = pickCurrentUnit(
      [
        unit({ id: "u1", sequence: 0, seenWords: 90, unseenWords: 10, lastAttemptDay: "2026-12-11" }),
        unit({ id: "u4", sequence: 3, seenWords: 30, unseenWords: 70, lastAttemptDay: "2026-12-09" }),
        unit({ id: "u6", sequence: 5, seenWords: 1, unseenWords: 99, lastAttemptDay: "2026-12-11" }),
      ],
      today
    );
    expect(pick).toMatchObject({ source: "recent-activity" });
    expect(pick!.unit.id).toBe("u4"); // one stray word in u6 is not the school unit
  });

  it("stale progress still gives a frontier; no progress gives next unmastered", () => {
    const stale = pickCurrentUnit(
      [
        unit({ id: "u1", sequence: 0, seenWords: 90, unseenWords: 10, lastAttemptDay: "2026-10-01" }),
        unit({ id: "u3", sequence: 2, seenWords: 20, unseenWords: 80, lastAttemptDay: "2026-10-02" }),
      ],
      today
    );
    expect(stale).toMatchObject({ source: "progress-frontier" });
    expect(stale!.unit.id).toBe("u3");

    const fresh = pickCurrentUnit(
      [unit({ id: "u1", sequence: 0 }), unit({ id: "u2", sequence: 1 })],
      today
    );
    expect(fresh).toMatchObject({ source: "next-unmastered" });
    expect(fresh!.unit.id).toBe("u1");
  });

  it("everything seen recycles from the first unit; no units is null", () => {
    const pick = pickCurrentUnit(
      [unit({ id: "u1", sequence: 0, unseenWords: 0 }), unit({ id: "u2", sequence: 1, unseenWords: 0 })],
      today
    );
    expect(pick).toMatchObject({ source: "recycle" });
    expect(pickCurrentUnit([], today)).toBeNull();
  });
});

describe("word selection", () => {
  it("exactly five new words, curriculum order, mastered/known/previous excluded", () => {
    const pool = [
      cand({ id: "a", sourcePage: 3 }),
      cand({ id: "b", sourcePage: 1 }),
      cand({ id: "c", sourcePage: 2 }),
      cand({ id: "d", sourcePage: 4 }),
      cand({ id: "e", sourcePage: 5 }),
      cand({ id: "f", sourcePage: 6 }),
      cand({ id: "mastered", sourcePage: 1, known: true, mastery: 5, correct: 9 }),
      cand({ id: "known", sourcePage: 1, known: true, mastery: 1, correct: 1 }),
      cand({ id: "yesterday", sourcePage: 1, previouslyAssigned: true, lastAssignedDay: "2026-12-11" }),
      cand({ id: "dup-text", word: "known", sourcePage: 1, knownText: true }),
    ];
    const picks = selectWordsOfDay(pool, 0);
    expect(picks.map((p) => p.candidate.id)).toEqual(["b", "c", "a", "d", "e"]);
    expect(picks.every((p) => p.source === "new")).toBe(true);
  });

  it("unit exhausted advances to the next unit, wrapping only after the last", () => {
    const pool = [
      cand({ id: "u2-a", unitSequence: 1, sourcePage: 1 }),
      cand({ id: "u2-b", unitSequence: 1, sourcePage: 2 }),
      cand({ id: "u3-a", unitSequence: 2, sourcePage: 1 }),
      cand({ id: "u3-b", unitSequence: 2, sourcePage: 2 }),
      cand({ id: "u3-c", unitSequence: 2, sourcePage: 3 }),
      cand({ id: "u1-a", unitSequence: 0, sourcePage: 1 }),
    ];
    // Current unit is sequence 1 with only 2 new words left.
    const picks = selectWordsOfDay(pool, 1);
    expect(picks.map((p) => p.candidate.id)).toEqual(["u2-a", "u2-b", "u3-a", "u3-b", "u3-c"]);
  });

  it("all new exhausted recycles the weakest, labelled, still exactly five", () => {
    const pool = [
      cand({ id: "new1" }),
      cand({ id: "strong", known: true, mastery: 4, correct: 8, wrong: 0 }),
      cand({ id: "weakest", known: true, mastery: 0, correct: 1, wrong: 5 }),
      cand({ id: "weak", known: true, mastery: 1, correct: 2, wrong: 3 }),
      cand({ id: "mid", known: true, mastery: 2, correct: 4, wrong: 1 }),
      cand({ id: "also-weak", known: true, mastery: 1, correct: 1, wrong: 2 }),
    ];
    const picks = selectWordsOfDay(pool, 0);
    expect(picks).toHaveLength(5);
    expect(picks[0]).toMatchObject({ source: "new" });
    expect(picks.slice(1).map((p) => p.candidate.id)).toEqual(["weakest", "weak", "also-weak", "mid"]);
    expect(picks.slice(1).every((p) => p.source === "recycled")).toBe(true);
  });
});

// ------------------------------------------------------------------ DB flow

function seedFamily() {
  const db = getDb();
  ensureWordsOfDaySchema();
  const now = new Date().toISOString();
  const parent = db.prepare(
    "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, ?, 'parent', 'active', ?, ?)"
  );
  parent.run("parent-wod", "wod@example.test", "ولي أمر", now, now);
  parent.run("parent-wod-other", "wod2@example.test", "ولي أمر آخر", now, now);
  const kid = db.prepare(
    "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, '🦁', '#E05A2B', ?, ?)"
  );
  kid.run("wod-hazem", "parent-wod", "حازم", "الصف الثاني الإعدادي", 1, now);
  kid.run("wod-hudhaifa", "parent-wod", "حذيفة", "الصف الرابع الابتدائي", 2, now);
  kid.run("wod-other", "parent-wod-other", "غريب", "الصف الرابع الابتدائي", 1, now);

  const folder = db.prepare(
    `INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, 'english', '', ?, ?)`
  );
  // Hazem lib:m2 — Unit 5 is the finals focus; Unit 1 also has unseen words.
  folder.run("wod-m2-subj", null, "lib:m2", "El-Moasser Guide English", "subject", 9, now);
  folder.run("wod-m2-u1", "wod-m2-subj", "lib:m2", "Unit 1: Gen Alpha", "unit", 1, now);
  folder.run("wod-m2-u5", "wod-m2-subj", "lib:m2", "Unit 5: Around the World", "unit", 5, now);
  folder.run("wod-m2-u6", "wod-m2-subj", "lib:m2", "Unit 6: Young Innovators", "unit", 6, now);
  // Hudhaifa lib:p4 — no finals plan in this seed path check below adds one.
  folder.run("wod-p4-subj", null, "lib:p4", "English Primary 4 First Term", "subject", 1, now);
  folder.run("wod-p4-u1", "wod-p4-subj", "lib:p4", "Unit 1: The Five Senses", "unit", 1, now);
  folder.run("wod-p4-u2", "wod-p4-subj", "lib:p4", "Unit 2: My Community", "unit", 2, now);

  const word = db.prepare(
    `INSERT OR IGNORE INTO vocab_words (id, folder_id, word, meaning_ar, phonetic_ar, example_en, example_ar, emoji, difficulty, source_page, created_at)
     VALUES (?, ?, ?, ?, '', ?, '', '📝', 1, ?, ?)`
  );
  for (let i = 1; i <= 8; i++) {
    word.run(`wod-m2-u5-w${i}`, "wod-m2-u5", `travel${i}`, `سفر ${i}`, `We travel ${i}.`, 200 + i, now);
    word.run(`wod-m2-u1-w${i}`, "wod-m2-u1", `alpha${i}`, `ألفا ${i}`, "", i, now);
    word.run(`wod-p4-u1-w${i}`, "wod-p4-u1", `sense${i}`, `حاسة ${i}`, "", i, now);
    word.run(`wod-p4-u2-w${i}`, "wod-p4-u2", `town${i}`, `بلدة ${i}`, "", i, now);
  }
  for (let i = 1; i <= 4; i++) {
    word.run(`wod-m2-u6-w${i}`, "wod-m2-u6", `invent${i}`, `اختراع ${i}`, "", i, now);
  }
  return db;
}

describe("assignment flow on a temp DB", () => {
  it("assigns five from the finals-focus unit, idempotent, SR-seeded, per-child separated", () => {
    const db = seedFamily();
    ensureFinalsSchema();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR REPLACE INTO finals_plans (child_id, enabled, start_date, oral_start, oral_end, written_start, written_end, created_at, updated_at)
       VALUES ('wod-hazem', 1, '2026-12-08', '2026-12-20', '2026-12-24', '2027-01-03', '2027-01-07', ?, ?)`
    ).run(now, now);
    db.prepare(
      `INSERT OR REPLACE INTO finals_plan_days (child_id, day, subject_folder_id, subject_name, subject_type, phase, source, focus_json, set_size, status)
       VALUES ('wod-hazem', '2026-12-14', 'wod-m2-subj', 'El-Moasser Guide English', 'english', 'build', 'weak', ?, 10, 'pending')`
    ).run(JSON.stringify(["Unit 5: Around the World", "Unit 1: Gen Alpha"]));

    // Hazem already knows travel1 (mastered) — it must be excluded.
    db.prepare(
      `INSERT OR REPLACE INTO word_progress (child_id, word_id, mastery_level, correct_count, wrong_count, next_review_at, updated_at)
       VALUES ('wod-hazem', 'wod-m2-u5-w1', 5, 9, 0, '2027-02-01T00:00:00.000Z', ?)`
    ).run(now);

    const sat = at("2026-12-12");
    const first = getWordsOfDay("wod-hazem", sat);
    expect(first.is_friday).toBe(false);
    expect(first.unit).toMatchObject({ id: "wod-m2-u5", source: "finals-focus" });
    expect(first.words.map((w) => w.word)).toEqual(["travel2", "travel3", "travel4", "travel5", "travel6"]);
    expect(first.total).toBe(5);
    expect(first.next_review_day).toBe("2026-12-13");

    // Idempotent: same day, later hour (even past UTC midnight) — same words, no dup rows.
    const again = getWordsOfDay("wod-hazem", at("2026-12-12", "23:30:00"));
    expect(again.words.map((w) => w.id)).toEqual(first.words.map((w) => w.id));
    const rows = db
      .prepare("SELECT COUNT(*) AS c FROM words_of_day WHERE child_id = 'wod-hazem' AND day = '2026-12-12'")
      .get() as { c: number };
    expect(rows.c).toBe(5);

    // SR insertion: box 0, due Sunday 00:00 Riyadh; mastered word untouched.
    const seeded = db
      .prepare(
        "SELECT mastery_level, correct_count, next_review_at FROM word_progress WHERE child_id = 'wod-hazem' AND word_id = 'wod-m2-u5-w2'"
      )
      .get() as { mastery_level: number; correct_count: number; next_review_at: string };
    expect(seeded.mastery_level).toBe(0);
    expect(seeded.correct_count).toBe(0);
    expect(seeded.next_review_at).toBe(new Date("2026-12-13T00:00:00+03:00").toISOString());
    const mastered = db
      .prepare("SELECT mastery_level, next_review_at FROM word_progress WHERE child_id = 'wod-hazem' AND word_id = 'wod-m2-u5-w1'")
      .get() as { mastery_level: number; next_review_at: string };
    expect(mastered).toMatchObject({ mastery_level: 5, next_review_at: "2027-02-01T00:00:00.000Z" });

    // Per-child separation: Hudhaifa gets his own grade's words, Hazem's rows unchanged.
    const hudhaifa = getWordsOfDay("wod-hudhaifa", sat);
    expect(hudhaifa.unit).toMatchObject({ id: "wod-p4-u1", source: "next-unmastered" });
    expect(hudhaifa.words.map((w) => w.word)).toEqual(["sense1", "sense2", "sense3", "sense4", "sense5"]);
    expect(
      (db.prepare("SELECT COUNT(*) AS c FROM words_of_day WHERE child_id = 'wod-hazem'").get() as { c: number }).c
    ).toBe(5);

    // Next study day: five different words (previous assignment excluded).
    const sun = getWordsOfDay("wod-hazem", at("2026-12-13"));
    expect(sun.words.map((w) => w.word)).toEqual(["travel7", "travel8", "invent1", "invent2", "invent3"]);

    // Mark learned: idempotent, feeds word progress once.
    const target = sun.words[0];
    const learned = markWordOfDayLearned("wod-hazem", target.id, at("2026-12-13", "13:00:00"));
    expect(learned.ok).toBe(true);
    if (learned.ok) {
      expect(learned.alreadyLearned).toBe(false);
      expect(learned.payload.learned_count).toBe(1);
    }
    const learnedAgain = markWordOfDayLearned("wod-hazem", target.id, at("2026-12-13", "14:00:00"));
    expect(learnedAgain.ok && learnedAgain.alreadyLearned).toBe(true);
    const prog = db
      .prepare("SELECT correct_count FROM word_progress WHERE child_id = 'wod-hazem' AND word_id = ?")
      .get(target.id) as { correct_count: number };
    expect(prog.correct_count).toBe(1);

    // Ownership: another child cannot mark Hazem's word; unknown word rejected.
    expect(markWordOfDayLearned("wod-other", target.id, at("2026-12-13"))).toEqual({
      ok: false,
      error: "not-assigned",
    });

    // Parent sees only own children with learned status.
    const parentView = getWordsOfDayForParent("parent-wod", at("2026-12-13"));
    expect(parentView.children.map((c) => c.child.id)).toEqual(["wod-hazem", "wod-hudhaifa"]);
    expect(parentView.children[0].words_of_day.learned_count).toBe(1);
    const otherParent = getWordsOfDayForParent("parent-wod-other", at("2026-12-13"));
    expect(otherParent.children.map((c) => c.child.id)).toEqual(["wod-other"]);
  });

  it("Friday assigns nothing and refuses practice; Thursday due date skips Friday", () => {
    const db = seedFamily();
    const fri = getWordsOfDay("wod-hudhaifa", at("2026-12-18"));
    expect(fri).toMatchObject({ is_friday: true, total: 0, words: [] });
    expect(
      (db.prepare("SELECT COUNT(*) AS c FROM words_of_day WHERE day = '2026-12-18'").get() as { c: number }).c
    ).toBe(0);
    expect(markWordOfDayLearned("wod-hudhaifa", "wod-p4-u1-w1", at("2026-12-18"))).toEqual({
      ok: false,
      error: "friday",
    });

    const thu = getWordsOfDay("wod-hudhaifa", at("2026-12-17"));
    expect(thu.total).toBe(5);
    expect(thu.next_review_day).toBe("2026-12-19");
    const due = db
      .prepare("SELECT next_review_at FROM word_progress WHERE child_id = 'wod-hudhaifa' AND word_id = ?")
      .get(thu.words[0].id) as { next_review_at: string };
    expect(due.next_review_at).toBe(new Date("2026-12-19T00:00:00+03:00").toISOString());
  });

  it("Riyadh boundary: 01:00 Riyadh Saturday is Saturday, not UTC Friday", () => {
    seedFamily();
    const early = getWordsOfDay("wod-hudhaifa", at("2026-12-19", "01:00:00"));
    expect(early.today).toBe("2026-12-19");
    expect(early.is_friday).toBe(false);
    expect(early.total).toBe(5);
  });
});
