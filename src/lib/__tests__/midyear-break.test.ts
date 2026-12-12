import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-midyear-break-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import {
  DEFAULT_MIDYEAR_SETTINGS,
  isFriday,
  midyearDayState,
  nextScheduledDay,
  normalizeMidyearDays,
  scheduledDaysBetween,
  selectMidyearSet,
  type MidyearCandidate,
} from "../midyear-break-core";
import {
  completeMidyearDay,
  ensureMidyearSchema,
  getMidyearForChild,
  getMidyearForParent,
  getMidyearSettings,
  updateMidyearSettings,
} from "../midyear-break";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

// Riyadh noon. 2027-01-07 Thu (last finals day), 01-08 Fri (plan start, rest),
// 01-09 Sat, 01-10 Sun, 01-11 Mon, 01-13 Wed, 01-15 Fri, 01-16 Sat.
const at = (day: string, time = "12:00:00") => Date.parse(`${day}T${time}+03:00`);
const defaults = DEFAULT_MIDYEAR_SETTINGS;

describe("mid-year schedule core (3 days/week, Friday impossible, Riyadh)", () => {
  it("start boundary: Jan 7 upcoming, Jan 8 is Friday rest, Jan 9 first set day", () => {
    expect(isFriday("2027-01-08")).toBe(true);
    expect(midyearDayState(defaults, "2027-01-07")).toBe("upcoming");
    expect(midyearDayState(defaults, "2027-01-08")).toBe("friday");
    expect(midyearDayState(defaults, "2027-01-09")).toBe("scheduled"); // Saturday
    expect(midyearDayState(defaults, "2027-01-10")).toBe("rest"); // Sunday
    expect(midyearDayState(defaults, "2027-01-11")).toBe("scheduled"); // Monday
    expect(midyearDayState(defaults, "2027-01-13")).toBe("scheduled"); // Wednesday
    expect(midyearDayState(defaults, "2027-01-15")).toBe("friday");
    expect(nextScheduledDay(defaults, "2027-01-07")).toBe("2027-01-09");
    expect(nextScheduledDay(defaults, "2027-01-09")).toBe("2027-01-11");
  });

  it("exactly three chosen days a week and never a Friday, over a month", () => {
    const days = scheduledDaysBetween(defaults, "2027-01-08", "2027-02-05");
    expect(days.slice(0, 6)).toEqual([
      "2027-01-09",
      "2027-01-11",
      "2027-01-13",
      "2027-01-16",
      "2027-01-18",
      "2027-01-20",
    ]);
    expect(days.some((d) => isFriday(d))).toBe(false);
    // Any 7 consecutive days contain exactly the 3 chosen weekdays.
    for (let start = 9; start <= 30; start++) {
      const from = `2027-01-${String(start).padStart(2, "0")}`;
      const to = new Date(Date.parse(`${from}T12:00:00+03:00`) + 6 * 86400000)
        .toISOString()
        .slice(0, 10);
      expect(scheduledDaysBetween(defaults, from, to)).toHaveLength(3);
    }
  });

  it("parent day choice: Friday rejected, exactly three distinct days required", () => {
    expect(normalizeMidyearDays([6, 5, 1])).toEqual({ ok: false, error: "friday" });
    expect(normalizeMidyearDays([5, 5, 5])).toEqual({ ok: false, error: "friday" });
    expect(normalizeMidyearDays([6, 1])).toEqual({ ok: false, error: "count" });
    expect(normalizeMidyearDays([6, 1, 3, 4])).toEqual({ ok: false, error: "count" });
    expect(normalizeMidyearDays([6, 6, 1])).toEqual({ ok: false, error: "count" });
    expect(normalizeMidyearDays([6, 1, 9])).toEqual({ ok: false, error: "invalid" });
    expect(normalizeMidyearDays("sat")).toEqual({ ok: false, error: "invalid" });
    expect(normalizeMidyearDays([3, 6, 1])).toEqual({ ok: true, days: [6, 1, 3] });
    expect(normalizeMidyearDays([4, 2, 0])).toEqual({ ok: true, days: [0, 2, 4] });
  });

  it("disabled and ended plans serve nothing; end date is honored", () => {
    expect(midyearDayState({ ...defaults, enabled: false }, "2027-01-09")).toBe("disabled");
    expect(nextScheduledDay({ ...defaults, enabled: false }, "2027-01-09")).toBeNull();
    const ended = { ...defaults, endDate: "2027-01-13" };
    expect(midyearDayState(ended, "2027-01-13")).toBe("scheduled");
    expect(midyearDayState(ended, "2027-01-16")).toBe("ended");
    expect(nextScheduledDay(ended, "2027-01-13")).toBeNull();
    expect(scheduledDaysBetween(ended, "2027-01-01", "2027-03-01")).toEqual([
      "2027-01-09",
      "2027-01-11",
      "2027-01-13",
    ]);
  });
});

const cand = (partial: Partial<MidyearCandidate> & { id: string }): MidyearCandidate => ({
  kind: "question",
  subject: "علوم",
  weakness: 0,
  due: false,
  recentlyAssigned: false,
  ...partial,
});

describe("set selection (weak/due first, even fallback, short)", () => {
  it("targets due and weak items across kinds with first-pass caps", () => {
    const pool: MidyearCandidate[] = [
      cand({ id: "q-weak-1", weakness: 10 }),
      cand({ id: "q-weak-2", weakness: 8 }),
      cand({ id: "q-weak-3", weakness: 6 }),
      cand({ id: "q-weak-4", weakness: 4 }),
      cand({ id: "q-weak-5", weakness: 2 }),
      cand({ id: "w-weak-1", kind: "word", subject: "إنجليزي", weakness: 5 }),
      cand({ id: "w-weak-2", kind: "word", subject: "إنجليزي", weakness: 3 }),
      cand({ id: "w-weak-3", kind: "word", subject: "إنجليزي", weakness: 1 }),
      cand({ id: "7x8", kind: "times", subject: "جدول الضرب", weakness: 5, due: true }),
      cand({ id: "q-even", subject: "رياضيات" }),
    ];
    const picks = selectMidyearSet(pool, "2027-01-09");
    expect(picks).toHaveLength(6);
    const ids = picks.map((p) => p.candidate.id);
    expect(ids).toContain("7x8"); // due times fact
    expect(ids).toContain("w-weak-1");
    expect(ids).toContain("w-weak-2");
    expect(ids.filter((id) => id.startsWith("q-weak"))).toHaveLength(3); // cap, not 5
    expect(picks.find((p) => p.candidate.id === "7x8")?.source).toBe("due");
    expect(picks.every((p) => p.source !== "even")).toBe(true);
    // Deterministic: same input + day, same set.
    expect(selectMidyearSet(pool, "2027-01-09").map((p) => p.candidate.id)).toEqual(ids);
  });

  it("thin evidence falls back to even subject coverage", () => {
    const pool: MidyearCandidate[] = [];
    for (const subject of ["علوم", "رياضيات", "عربي"]) {
      for (let i = 1; i <= 4; i++) pool.push(cand({ id: `${subject}-${i}`, subject }));
    }
    const picks = selectMidyearSet(pool, "2027-01-09");
    expect(picks).toHaveLength(6);
    expect(picks.every((p) => p.source === "even")).toBe(true);
    const perSubject = new Map<string, number>();
    for (const p of picks) perSubject.set(p.candidate.subject, (perSubject.get(p.candidate.subject) || 0) + 1);
    expect([...perSubject.values()].sort()).toEqual([2, 2, 2]);
  });

  it("recently assigned items are deprioritized and size stays within 5-8", () => {
    const pool = [
      cand({ id: "seen-yesterday", weakness: 9, recentlyAssigned: true }),
      cand({ id: "fresh-weak", weakness: 1 }),
      ...Array.from({ length: 10 }, (_, i) => cand({ id: `even-${i}`, subject: `مادة ${i % 3}` })),
    ];
    const picks = selectMidyearSet(pool, "2027-01-11", 99);
    expect(picks.length).toBeLessThanOrEqual(8);
    expect(picks[0].candidate.id).toBe("fresh-weak");
    expect(selectMidyearSet(pool, "2027-01-11", 6)).toHaveLength(6);
  });
});

// ------------------------------------------------------------------ DB flow

function seedFamily() {
  const db = getDb();
  ensureMidyearSchema();
  const now = new Date().toISOString();
  const parent = db.prepare(
    "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, ?, 'parent', 'active', ?, ?)"
  );
  parent.run("parent-mid", "mid@example.test", "ولي أمر", now, now);
  parent.run("parent-mid-other", "mid2@example.test", "ولي أمر آخر", now, now);
  const kid = db.prepare(
    "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, '🦁', '#E05A2B', ?, ?)"
  );
  kid.run("mid-hazem", "parent-mid", "حازم", "الصف الثاني الإعدادي", 1, now);
  kid.run("mid-hudhaifa", "parent-mid", "حذيفة", "الصف الرابع الابتدائي", 2, now);
  kid.run("mid-other", "parent-mid-other", "غريب", "الصف الرابع الابتدائي", 1, now);

  const folder = db.prepare(
    `INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, '', ?, ?)`
  );
  // Hazem lib:m2 — science / english / math subjects with units.
  folder.run("mid-m2-sci", null, "lib:m2", "علوم", "subject", "science", 1, now);
  folder.run("mid-m2-sci-u1", "mid-m2-sci", "lib:m2", "وحدة العلوم", "unit", "science", 1, now);
  folder.run("mid-m2-eng", null, "lib:m2", "إنجليزي", "subject", "english", 2, now);
  folder.run("mid-m2-eng-u1", "mid-m2-eng", "lib:m2", "Unit 1", "unit", "english", 1, now);
  folder.run("mid-m2-math", null, "lib:m2", "رياضيات", "subject", "math", 3, now);
  folder.run("mid-m2-math-u1", "mid-m2-math", "lib:m2", "وحدة الرياضيات", "unit", "math", 1, now);
  // Hudhaifa lib:p4 — thin evidence, even coverage.
  folder.run("mid-p4-sci", null, "lib:p4", "علوم ابتدائي", "subject", "science", 1, now);
  folder.run("mid-p4-sci-u1", "mid-p4-sci", "lib:p4", "وحدة", "unit", "science", 1, now);
  folder.run("mid-p4-eng", null, "lib:p4", "إنجليزي ابتدائي", "subject", "english", 2, now);
  folder.run("mid-p4-eng-u1", "mid-p4-eng", "lib:p4", "Unit 1", "unit", "english", 1, now);

  const question = db.prepare(
    `INSERT OR IGNORE INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at)
     VALUES (?, ?, 'mcq', ?, ?, ?, '', 1, ?)`
  );
  const addQuestions = (prefix: string, folderId: string, count: number) => {
    for (let i = 1; i <= count; i++) {
      question.run(
        `${prefix}-q${i}`,
        folderId,
        `سؤال ${prefix} ${i}؟`,
        JSON.stringify([`صح ${i}`, `غلط أ ${i}`, `غلط ب ${i}`, `غلط ج ${i}`]),
        `صح ${i}`,
        now
      );
    }
  };
  addQuestions("mid-sci", "mid-m2-sci-u1", 10);
  addQuestions("mid-eng", "mid-m2-eng-u1", 6);
  addQuestions("mid-math", "mid-m2-math-u1", 6);
  addQuestions("mid-p4sci", "mid-p4-sci-u1", 6);
  addQuestions("mid-p4eng", "mid-p4-eng-u1", 6);

  const word = db.prepare(
    `INSERT OR IGNORE INTO vocab_words (id, folder_id, word, meaning_ar, phonetic_ar, example_en, example_ar, emoji, difficulty, source_page, created_at)
     VALUES (?, ?, ?, ?, '', '', '', '📝', 1, ?, ?)`
  );
  for (let i = 1; i <= 8; i++) word.run(`mid-w${i}`, "mid-m2-eng-u1", `word${i}`, `معنى ${i}`, i, now);
  for (let i = 1; i <= 6; i++) word.run(`mid-p4w${i}`, "mid-p4-eng-u1", `kid${i}`, `معنى طفل ${i}`, i, now);

  // Hazem's weak/due evidence: science lapses, weak words, weak times facts.
  const review = db.prepare(
    `INSERT OR REPLACE INTO item_reviews (child_id, item_type, item_id, ease, interval_days, reps, lapses, due_at, last_result, last_source, updated_at)
     VALUES ('mid-hazem', 'question', ?, 2.5, 1, 0, ?, '2027-01-05T04:00:00.000Z', 0, 'quiz', ?)`
  );
  review.run("mid-sci-q1", 5, now);
  review.run("mid-sci-q2", 3, now);
  const wp = db.prepare(
    `INSERT OR REPLACE INTO word_progress (child_id, word_id, mastery_level, correct_count, wrong_count, next_review_at, updated_at)
     VALUES ('mid-hazem', ?, 0, 1, ?, '2027-01-05T00:00:00.000Z', ?)`
  );
  wp.run("mid-w1", 4, now);
  wp.run("mid-w2", 2, now);
  const fact = db.prepare(
    `INSERT OR REPLACE INTO tt_facts (child_id, a, b, attempts, wrong, review_stage, next_review_at, last_seen_at)
     VALUES ('mid-hazem', ?, ?, 6, ?, 1, '2027-01-05T00:00:00.000Z', ?)`
  );
  fact.run(7, 8, 5, now);
  fact.run(6, 7, 2, now);
  return db;
}

describe("plan flow on a temp DB", () => {
  it("defaults are virtual until a parent view; upcoming/Friday/rest serve nothing", () => {
    const db = seedFamily();
    // Before the start: upcoming, no set, and no settings row written by a child view.
    const before = getMidyearForChild("mid-hazem", at("2027-01-07"));
    expect(before.state).toBe("upcoming");
    expect(before.set).toBeNull();
    expect(before.next_day).toBe("2027-01-09");
    expect(before.settings).toMatchObject({ enabled: true, days: [6, 1, 3], persisted: false });

    // Jan 8 (Friday, the start date itself): rest, nothing assigned.
    const friday = getMidyearForChild("mid-hazem", at("2027-01-08"));
    expect(friday.state).toBe("friday");
    expect(friday.set).toBeNull();
    expect(
      (db.prepare("SELECT COUNT(*) AS c FROM midyear_break_days WHERE child_id = 'mid-hazem'").get() as { c: number }).c
    ).toBe(0);
    expect(
      (db.prepare("SELECT COUNT(*) AS c FROM midyear_break_settings WHERE child_id = 'mid-hazem'").get() as { c: number }).c
    ).toBe(0);

    // Sunday is a rest day with the default Sat/Mon/Wed choice.
    const sunday = getMidyearForChild("mid-hazem", at("2027-01-10"));
    expect(sunday.state).toBe("rest");
    expect(sunday.set).toBeNull();
    expect(sunday.next_day).toBe("2027-01-11");
  });

  it("first scheduled day: short targeted set, deterministic and idempotent", () => {
    const db = seedFamily();
    const sat = getMidyearForChild("mid-hazem", at("2027-01-09"));
    expect(sat.state).toBe("scheduled");
    expect(sat.set).not.toBeNull();
    const items = sat.set!.items;
    expect(items.length).toBeGreaterThanOrEqual(5);
    expect(items.length).toBeLessThanOrEqual(8);
    const ids = items.map((i) => `${i.kind}:${i.id}`);
    expect(ids).toContain("question:mid-sci-q1"); // most lapses, due
    expect(ids).toContain("word:mid-w1"); // weakest word, due
    expect(ids).toContain("times:7x8"); // weakest times fact, due
    expect(items.every((i) => i.source === "weak" || i.source === "due")).toBe(true);

    // Same day again (even late evening Riyadh): identical snapshot, one row.
    const again = getMidyearForChild("mid-hazem", at("2027-01-09", "23:30:00"));
    expect(again.set!.items.map((i) => i.id)).toEqual(items.map((i) => i.id));
    expect(
      (db.prepare("SELECT COUNT(*) AS c FROM midyear_break_days WHERE child_id = 'mid-hazem' AND day = '2027-01-09'").get() as { c: number }).c
    ).toBe(1);
  });

  it("missed day: simply skipped, no penalty, no catch-up pileup", () => {
    const db = seedFamily();
    const xpBefore = (db.prepare("SELECT COUNT(*) AS c FROM xp_events WHERE child_id = 'mid-hazem'").get() as { c: number }).c;
    // Hazem never completed Saturday Jan 9. Monday's set is its own short set.
    const mon = getMidyearForChild("mid-hazem", at("2027-01-11"));
    expect(mon.state).toBe("scheduled");
    expect(mon.set!.items).toHaveLength(6); // same short size, not Saturday+Monday
    expect(mon.progress).toMatchObject({ doneDays: 0, skippedDays: 1, scheduledSoFar: 2 });
    // Nothing was recorded against him for missing Saturday.
    const xpAfter = (db.prepare("SELECT COUNT(*) AS c FROM xp_events WHERE child_id = 'mid-hazem'").get() as { c: number }).c;
    expect(xpAfter).toBe(xpBefore);
    // A missed day can no longer be completed later.
    expect(completeMidyearDay("mid-hazem", [], at("2027-01-10"))).toEqual({
      ok: false,
      error: "not-scheduled",
    });
  });

  it("completion records once through existing systems; repeats never double-count", () => {
    const db = seedFamily();
    const mon = getMidyearForChild("mid-hazem", at("2027-01-11"));
    const items = mon.set!.items;

    // Incomplete submission is refused and records nothing.
    expect(
      completeMidyearDay("mid-hazem", [{ kind: items[0].kind, id: items[0].id, chosen: items[0].answer }], at("2027-01-11", "13:00:00"))
    ).toEqual({ ok: false, error: "incomplete" });

    const answers = items.map((item, i) => ({
      kind: item.kind,
      id: item.id,
      chosen: i === 0 ? item.options.find((o) => o !== item.answer) || "غلط" : item.answer,
    }));
    const done = completeMidyearDay("mid-hazem", answers, at("2027-01-11", "14:00:00"));
    expect(done).toEqual({ ok: true, alreadyDone: false, score: items.length - 1, total: items.length });

    // Existing records were fed: question review, word progress, times facts.
    const questionItem = items.find((i) => i.kind === "question");
    if (questionItem) {
      const row = db
        .prepare("SELECT last_source FROM item_reviews WHERE child_id = 'mid-hazem' AND item_id = ?")
        .get(questionItem.id) as { last_source: string };
      expect(row.last_source).toBe("midyear-break");
    }
    const wordItem = items.find((i) => i.kind === "word");
    const wordCounts = wordItem
      ? (db
          .prepare("SELECT correct_count + wrong_count AS n FROM word_progress WHERE child_id = 'mid-hazem' AND word_id = ?")
          .get(wordItem.id) as { n: number }).n
      : null;
    const timesItem = items.find((i) => i.kind === "times");
    const timesAttempts = timesItem
      ? (db
          .prepare("SELECT attempts FROM tt_facts WHERE child_id = 'mid-hazem' AND a = ? AND b = ?")
          .get((timesItem as { a: number }).a, (timesItem as { b: number }).b) as { attempts: number }).attempts
      : null;

    // Re-submitting (even with different answers) returns the stored score only.
    const again = completeMidyearDay(
      "mid-hazem",
      items.map((item) => ({ kind: item.kind, id: item.id, chosen: item.answer })),
      at("2027-01-11", "15:00:00")
    );
    expect(again).toEqual({ ok: true, alreadyDone: true, score: items.length - 1, total: items.length });
    if (wordItem) {
      const after = (db
        .prepare("SELECT correct_count + wrong_count AS n FROM word_progress WHERE child_id = 'mid-hazem' AND word_id = ?")
        .get(wordItem.id) as { n: number }).n;
      expect(after).toBe(wordCounts);
    }
    if (timesItem) {
      const after = (db
        .prepare("SELECT attempts FROM tt_facts WHERE child_id = 'mid-hazem' AND a = ? AND b = ?")
        .get((timesItem as { a: number }).a, (timesItem as { b: number }).b) as { attempts: number }).attempts;
      expect(after).toBe(timesAttempts);
    }

    const view = getMidyearForChild("mid-hazem", at("2027-01-11", "16:00:00"));
    expect(view.set?.status).toBe("done");
    expect(view.progress).toMatchObject({ doneDays: 1, skippedDays: 1 });
  });

  it("parent controls: lazy defaults, per-child days, Friday refused, disable/enable, end date", () => {
    const db = seedFamily();
    // Parent view creates the default rows (enabled, Sat/Mon/Wed) for own children only.
    const parentView = getMidyearForParent("parent-mid", at("2026-12-20"));
    expect(parentView.children.map((c) => c.child.id)).toEqual(["mid-hazem", "mid-hudhaifa"]);
    for (const child of parentView.children) {
      expect(child.settings).toMatchObject({ enabled: true, days: [6, 1, 3], endDate: null, persisted: true });
      expect(child.state).toBe("upcoming");
    }
    const otherParent = getMidyearForParent("parent-mid-other", at("2026-12-20"));
    expect(otherParent.children.map((c) => c.child.id)).toEqual(["mid-other"]);

    // Friday can never be chosen, and exactly three days are required.
    expect(updateMidyearSettings("mid-hudhaifa", { days: [6, 5, 1] })).toEqual({ ok: false, error: "friday" });
    expect(updateMidyearSettings("mid-hudhaifa", { days: [6, 1] })).toEqual({ ok: false, error: "count" });
    expect(getMidyearSettings("mid-hudhaifa").days).toEqual([6, 1, 3]);

    // Per-child choice: Hudhaifa moves to Sun/Tue/Thu; Hazem is untouched.
    const moved = updateMidyearSettings("mid-hudhaifa", { days: [0, 2, 4] });
    expect(moved.ok).toBe(true);
    expect(getMidyearForChild("mid-hudhaifa", at("2027-01-09")).state).toBe("rest"); // Saturday now rest
    const sunday = getMidyearForChild("mid-hudhaifa", at("2027-01-10"));
    expect(sunday.state).toBe("scheduled");
    expect(sunday.set!.items.length).toBeGreaterThanOrEqual(5); // even-coverage fallback
    expect(sunday.set!.items.every((i) => i.source === "even")).toBe(true);
    expect(getMidyearSettings("mid-hazem").days).toEqual([6, 1, 3]);

    // Disable: scheduled days serve nothing; re-enable restores the same plan.
    expect(updateMidyearSettings("mid-hudhaifa", { enabled: false }).ok).toBe(true);
    const disabled = getMidyearForChild("mid-hudhaifa", at("2027-01-12")); // Tuesday
    expect(disabled.state).toBe("disabled");
    expect(disabled.set).toBeNull();
    expect(
      (db.prepare("SELECT COUNT(*) AS c FROM midyear_break_days WHERE child_id = 'mid-hudhaifa' AND day = '2027-01-12'").get() as { c: number }).c
    ).toBe(0);
    expect(updateMidyearSettings("mid-hudhaifa", { enabled: true }).ok).toBe(true);
    expect(getMidyearForChild("mid-hudhaifa", at("2027-01-12")).state).toBe("scheduled");

    // Optional end date, validated against the plan start.
    expect(updateMidyearSettings("mid-hudhaifa", { endDate: "2027-01-01" })).toEqual({
      ok: false,
      error: "invalid-end-date",
    });
    expect(updateMidyearSettings("mid-hudhaifa", { endDate: "2027-01-14" }).ok).toBe(true);
    expect(getMidyearForChild("mid-hudhaifa", at("2027-01-14")).state).toBe("scheduled"); // Thursday
    expect(getMidyearForChild("mid-hudhaifa", at("2027-01-17")).state).toBe("ended"); // Sunday after end
    expect(updateMidyearSettings("mid-hudhaifa", { endDate: null }).ok).toBe(true);
    expect(getMidyearSettings("mid-hudhaifa").endDate).toBeNull();
  });

  it("Riyadh timezone boundaries decide the day, not UTC", () => {
    seedFamily();
    // 01:00 Riyadh Saturday Jan 9 is still Friday in UTC — the set is Saturday's.
    const early = getMidyearForChild("mid-hazem", at("2027-01-09", "01:00:00"));
    expect(early.today).toBe("2027-01-09");
    expect(early.state).toBe("scheduled");
    // 23:30 Riyadh Friday Jan 8 is Friday rest even though UTC is 20:30 Friday too,
    // and 00:30 Riyadh Saturday flips to the scheduled day.
    expect(getMidyearForChild("mid-hazem", at("2027-01-08", "23:30:00")).state).toBe("friday");
    expect(getMidyearForChild("mid-hazem", at("2027-01-09", "00:30:00")).today).toBe("2027-01-09");
  });
});
