import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-ten-more-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { addScheduleBlock } from "../next-ten";
import { ensureEightIdeasSchema } from "../eight-ideas";
import { isFeatureNew } from "../new-features";
import {
  dailyMathCorrect, dailyMathProblem, masteryBand, monthlyGoalProgress,
  pickBedtimeFlashcards, saturdaySummary, saturdayWeekKey, scoreArabicReading,
  scoreWordSprint, smartReminderPlan, validateMonthlyGoal, weeklyChildSummaryText,
  weakestSubject,
} from "../ten-more-core";
import {
  answerDailyMath, answerSaturdayTest, arabicReadingDeck, bedtimeFlashcards,
  completeBedtimeFlashcards, dailyMathState, familyMonthlyGoal, finishWordSprint,
  recordArabicReading, saturdayParentView, saturdayTestState, sendSmartReminders,
  setFamilyMonthlyGoal, smartReminderState, startWordSprint, subjectMasteryMap,
  weeklyChildSummary,
} from "../ten-more";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

const db = getDb();
const now = new Date().toISOString();
db.prepare("INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES ('p1','p@test','بابا','owner','active',?,?)").run(now, now);
for (const [id, name, grade] of [["hazem", "حازم", "الصف الثاني الإعدادي"], ["hudhaifa", "حذيفة", "الصف الرابع الابتدائي"]] as const) {
  db.prepare("INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'p1', ?, ?, ?)").run(id, name, grade, now);
}
// Math subject + unit + questions (mistake notebook), Arabic subject + cards, English words.
db.prepare("INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('subj-math', NULL, 'hazem', 'رياضيات', 'subject', 'math', ?)").run(now);
db.prepare("INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('unit-math', 'subj-math', 'hazem', 'الجبر', 'unit', 'math', ?)").run(now);
db.prepare("INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('subj-ar', NULL, 'hazem', 'لغة عربية', 'subject', 'arabic', ?)").run(now);
db.prepare("INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('unit-ar', 'subj-ar', 'hazem', 'النحو', 'unit', 'arabic', ?)").run(now);
db.prepare("INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('subj-en', NULL, 'hazem', 'إنجليزي', 'subject', 'english', ?)").run(now);
for (let i = 1; i <= 4; i++) {
  db.prepare("INSERT OR IGNORE INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, created_at) VALUES (?, 'unit-math', 'mcq', ?, ?, ?, ?)")
    .run(`mq${i}`, `سؤال رياضيات ${i}: ${i} + ${i} = ؟`, JSON.stringify([String(i * 2), String(i * 2 + 1)]), String(i * 2), now);
}
db.prepare("INSERT OR IGNORE INTO study_cards (id, folder_id, front, back, created_at) VALUES ('ac1','unit-ar','الفاعل','الفاعل هو الاسم المرفوع الذي قام بالفعل في الجملة الفعلية',?)").run(now);
const WORDS: Array<[string, string]> = [
  ["think", "يفكر"], ["school", "مدرسة"], ["book", "كتاب"], ["water", "ماء"],
  ["friend", "صديق"], ["happy", "سعيد"], ["house", "بيت"], ["sun", "شمس"],
  ["cat", "قطة"], ["run", "يجري"], ["big", "كبير"], ["small", "صغير"],
];
WORDS.forEach(([word, meaning], i) => {
  db.prepare("INSERT OR IGNORE INTO vocab_words (id, folder_id, word, meaning_ar, created_at) VALUES (?, 'subj-en', ?, ?, ?)")
    .run(`w${i}`, word, meaning, now);
});

describe("core: dates + saturday summary", () => {
  it("week starts Saturday; Friday belongs to the week that started before it", () => {
    expect(saturdayWeekKey("2026-12-12")).toBe("2026-12-12"); // Saturday
    expect(saturdayWeekKey("2026-12-09")).toBe("2026-12-05"); // Wednesday
    expect(saturdayWeekKey("2026-12-11")).toBe("2026-12-05"); // Friday
  });
  it("summary splits improved vs still-wrong subjects", () => {
    const s = saturdaySummary([
      { subject_name: "رياضيات", correct: true },
      { subject_name: "علوم", correct: false },
      { subject_name: "علوم", correct: true },
    ]);
    expect(s.improved).toEqual(["رياضيات"]);
    expect(s.stillWrong).toEqual(["علوم"]);
    expect(s.message).toContain("لسه بيغلط في: علوم");
  });
});

describe("1 Saturday mistake test (server)", () => {
  it("peek on a weekday never builds the snapshot; Saturday start builds from notebook", () => {
    // Seed open mistakes via the notebook table directly.
    ensureEightIdeasSchema();
    for (let i = 1; i <= 4; i++) {
      db.prepare(
        `INSERT OR REPLACE INTO mistake_notebook (child_id, question_id, folder_id, status, wrong_count, correct_streak, last_wrong_at, updated_at)
         VALUES ('hazem', ?, 'unit-math', 'open', 2, 0, ?, ?)`
      ).run(`mq${i}`, "2026-12-10T10:00:00.000Z", now);
    }
    db.prepare("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('mistakes_backfilled:hazem', '1', ?)").run(now);
    const wed = saturdayTestState("hazem", "2026-12-09", true);
    expect(wed.isSaturday).toBe(false);
    expect(wed.started).toBe(false);
    expect(wed.available).toBe(4);
    const sat = saturdayTestState("hazem", "2026-12-12", true);
    expect(sat.isSaturday).toBe(true);
    expect(sat.started).toBe(true);
    expect(sat.items).toHaveLength(4);
    expect(sat.items[0].correct_answer).toBeNull(); // hidden until answered
  });
  it("answering completes the test and the parent view reports improved/still-wrong", () => {
    for (let i = 1; i <= 4; i++) {
      const r = answerSaturdayTest("hazem", `mq${i}`, i === 4 ? "999" : String(i * 2), "2026-12-12");
      expect(r.ok).toBe(true);
    }
    const state = saturdayTestState("hazem", "2026-12-12");
    expect(state.completed).toBe(true);
    expect(state.summary.correct).toBe(3);
    expect(state.summary.stillWrong).toEqual(["رياضيات"]);
    const parent = saturdayParentView("p1", "2026-12-12");
    const hazem = parent.find((r) => r.child.id === "hazem")!;
    expect(hazem.completed).toBe(true);
    expect(hazem.summary.message).toContain("3/4");
  });
});

describe("2 Arabic reading aloud", () => {
  it("scores word-by-word, folds hamza/ة variants, gives tashkeel tips + honest note", () => {
    const good = scoreArabicReading("ذَهَبَ الطَّالِبُ إِلَى الْمَدْرَسَةِ", "ذهب الطالب الى المدرسة");
    expect(good.score).toBe(100);
    expect(good.tashkeelNote).toContain("مش بيرجّع التشكيل");
    const bad = scoreArabicReading("الْمَدْرَسَةُ كَبِيرَةٌ", "المدرسه صغيره");
    expect(bad.score).toBeLessThan(100);
    expect(bad.tips.length).toBeGreaterThan(0);
  });
  it("deck comes from the child's Arabic lessons; attempts recorded", () => {
    const deck = arabicReadingDeck("hazem");
    expect(deck.fromLessons).toBe(true);
    expect(deck.passages[0].text).toContain("الفاعل");
    const r = recordArabicReading("hazem", { title: deck.passages[0].title, target: deck.passages[0].text, heard: deck.passages[0].text });
    expect(r.score).toBe(100);
    const fallback = arabicReadingDeck("hudhaifa");
    expect(fallback.fromLessons).toBe(false);
    expect(fallback.passages[0].text).toMatch(/[ً-ٟ]/); // vocalized
  });
});

describe("3 daily life math", () => {
  it("deterministic per seed, level-aware, answer checks out", () => {
    const a = dailyMathProblem("hazem:2026-12-09", "prep");
    const b = dailyMathProblem("hazem:2026-12-09", "prep");
    expect(a).toEqual(b);
    expect(dailyMathCorrect(a, a.answer)).toBe(true);
    expect(dailyMathCorrect(a, a.answer + 5)).toBe(false);
    for (const level of ["young", "primary", "prep"] as const) {
      for (let d = 1; d <= 28; d++) {
        const p = dailyMathProblem(`kid:2026-12-${String(d).padStart(2, "0")}`, level);
        expect(Number.isFinite(p.answer)).toBe(true);
        expect(p.text.length).toBeGreaterThan(10);
      }
    }
  });
  it("server: Friday rest, answer hidden until solved, XP once", () => {
    expect(dailyMathState("hazem", "2026-12-11").friday).toBe(true); // Friday
    const state = dailyMathState("hazem", "2026-12-09");
    expect(state.friday).toBe(false);
    if (!state.friday) expect(state.answer).toBeUndefined();
    const problem = dailyMathProblem("hazem:2026-12-09", "prep");
    const wrong = answerDailyMath("hazem", problem.answer + 100, "2026-12-09");
    expect(wrong.ok && wrong.correct).toBe(false);
    const right = answerDailyMath("hazem", problem.answer, "2026-12-09");
    expect(right.ok && right.correct).toBe(true);
    if (right.ok) expect(right.explanation).toBeTruthy();
    expect(dailyMathState("hazem", "2026-12-09")).toMatchObject({ solved: true });
  });
});

describe("4 bedtime voice flashcards", () => {
  it("picks weak words deduped and capped; completion logs once", () => {
    const picked = pickBedtimeFlashcards([
      { word_id: "a", word: "think", meaning_ar: "يفكر", emoji: "" },
      { word_id: "a", word: "think", meaning_ar: "يفكر", emoji: "" },
      { word_id: "b", word: "book", meaning_ar: "كتاب", emoji: "" },
    ]);
    expect(picked).toHaveLength(2);
    const deck = bedtimeFlashcards("hazem", "2026-12-09");
    expect(deck.cards.length).toBeGreaterThan(0);
    expect(deck.cards.length).toBeLessThanOrEqual(8);
    completeBedtimeFlashcards("hazem", deck.cards.length, "2026-12-09");
    expect(bedtimeFlashcards("hazem", "2026-12-09").doneToday).toBe(true);
  });
});

describe("5 monthly family goal", () => {
  it("validates and computes progress", () => {
    expect(validateMonthlyGoal(5, "خروجة").ok).toBe(false);
    expect(validateMonthlyGoal(500, "").ok).toBe(false);
    expect(validateMonthlyGoal(500, "خروجة آيس كريم").ok).toBe(true);
    expect(monthlyGoalProgress(250, 500)).toMatchObject({ pct: 50, remaining: 250, done: false });
  });
  it("server sums real activity across kids, Friday excluded", () => {
    // 2026-12-09 Wed (counts), 2026-12-11 Fri (never counts).
    db.prepare("INSERT OR REPLACE INTO practice_sessions (id, child_id, mode, score, total, created_at) VALUES ('ps1','hazem','quiz',8,10,?)")
      .run(new Date("2026-12-09T12:00:00+03:00").toISOString());
    db.prepare("INSERT OR REPLACE INTO practice_sessions (id, child_id, mode, score, total, created_at) VALUES ('ps2','hudhaifa','quiz',5,5,?)")
      .run(new Date("2026-12-09T12:00:00+03:00").toISOString());
    db.prepare("INSERT OR REPLACE INTO practice_sessions (id, child_id, mode, score, total, created_at) VALUES ('ps3','hazem','quiz',9,9,?)")
      .run(new Date("2026-12-11T12:00:00+03:00").toISOString());
    const set = setFamilyMonthlyGoal("p1", 100, "خروجة آيس كريم", "2026-12-09");
    expect(set.ok).toBe(true);
    const goal = familyMonthlyGoal("p1", "2026-12-09");
    expect(goal.configured).toBe(true);
    expect(goal.progress.answered).toBeGreaterThanOrEqual(15);
    expect(goal.perChild.find((k) => k.child.id === "hudhaifa")?.answered).toBe(5);
  });
});

describe("6 mastery map", () => {
  it("bands and weakest-subject picking", () => {
    expect(masteryBand(90, 10)).toBe("strong");
    expect(masteryBand(60, 10)).toBe("growing");
    expect(masteryBand(20, 10)).toBe("weak");
    expect(masteryBand(0, 0)).toBe("new");
    const weakest = weakestSubject([
      { subject_id: "a", subject_name: "أ", subject_type: "math", total: 10, attempted: 10, mastered: 9, pct: 90, band: "strong" },
      { subject_id: "b", subject_name: "ب", subject_type: "science", total: 10, attempted: 10, mastered: 3, pct: 30, band: "weak" },
    ]);
    expect(weakest?.subject_id).toBe("b");
  });
  it("server map covers the child's subjects with real totals", () => {
    const map = subjectMasteryMap("hazem");
    const names = map.subjects.map((s) => s.subject_name);
    expect(names).toContain("رياضيات");
    expect(names).toContain("لغة عربية");
    expect(map.subjects.every((s) => s.total > 0)).toBe(true);
  });
});

describe("8 smart schedule reminder", () => {
  it("reminds lead-minutes before the suggested window, never Friday, not fixed-time", () => {
    const windows = [{ start: "16:00", end: "18:00" }];
    expect(smartReminderPlan(windows, 15 * 60 + 50, 3, 15)).toMatchObject({ windowStart: "16:00", remindAt: "15:45", dueNow: true });
    expect(smartReminderPlan(windows, 14 * 60, 3, 15)).toMatchObject({ remindAt: "15:45", dueNow: false });
    expect(smartReminderPlan(windows, 15 * 60 + 50, 5, 15).dueNow).toBe(false); // Friday
    expect(smartReminderPlan([], 15 * 60, 3, 15).windowStart).toBeNull();
    expect(smartReminderPlan(windows, 17 * 60, 3, 15).windowStart).toBeNull(); // window already started
  });
  it("server state follows the child's schedule; sending dedupes per window/day", async () => {
    addScheduleBlock("hazem", { weekday: 6, title: "مدرسة", kind: "school", start: "07:00", end: "12:00" });
    const saturday1250 = new Date("2026-12-12T12:50:00+03:00");
    const state = smartReminderState("hazem", saturday1250);
    expect(state.plan.windowStart).toBe("13:00");
    expect(state.plan.dueNow).toBe(true);
    const first = await sendSmartReminders("p1", saturday1250);
    expect(first.skipped).toBeNull();
    const second = await sendSmartReminders("p1", saturday1250);
    expect(second.sent).toBe(0);
    expect(smartReminderState("hazem", saturday1250).alreadySent).toBe(true);
    const friday = await sendSmartReminders("p1", new Date("2026-12-11T12:50:00+03:00"));
    expect(friday.skipped).toBe("friday");
  });
});

describe("9 one-minute word sprint", () => {
  it("scores only deck words, once each", () => {
    const deck = [{ word_id: "a", meaning_ar: "يفكر" }, { word_id: "b", meaning_ar: "كتاب" }];
    expect(scoreWordSprint(deck, [
      { word_id: "a", meaning_ar: "يفكر" },
      { word_id: "a", meaning_ar: "يفكر" },
      { word_id: "b", meaning_ar: "مدرسة" },
      { word_id: "zz", meaning_ar: "يفكر" },
    ])).toEqual({ correct: 1, answered: 2 });
  });
  it("server session: deck issued, answers verified, record tracked, no replay", () => {
    const start = startWordSprint("hazem");
    expect(start.ok).toBe(true);
    if (!start.ok) return;
    expect(start.deck.length).toBeGreaterThanOrEqual(6);
    expect(start.deck[0].options.length).toBeGreaterThanOrEqual(2);
    const answers = start.deck.slice(0, 5).map((d) => ({
      word_id: d.word_id,
      meaning_ar: WORDS.find(([w]) => w === d.word)![1],
    }));
    const finish = finishWordSprint("hazem", start.sessionId, answers);
    expect(finish.ok && finish.correct).toBe(5);
    if (finish.ok) expect(finish.record).toBeGreaterThanOrEqual(5);
    expect(finishWordSprint("hazem", start.sessionId, answers).ok).toBe(false);
  });
});

describe("10 weekly voice summary for the child", () => {
  it("built only from real numbers; empty week says so honestly", () => {
    const empty = weeklyChildSummaryText({
      childName: "حازم", answered: 0, correct: 0, activeDays: 0,
      bestSubject: null, weakestSubject: null, masteredMistakes: 0, dailyGoal: 40,
    });
    expect(empty.best).toContain("لسه ما حلّيتش");
    const full = weeklyChildSummaryText({
      childName: "حازم", answered: 100, correct: 80, activeDays: 5,
      bestSubject: { name: "رياضيات", correct: 30, answered: 35 },
      weakestSubject: { name: "علوم", pct: 40 }, masteredMistakes: 3, dailyGoal: 40,
    });
    expect(full.best).toContain("100");
    expect(full.best).toContain("رياضيات");
    expect(full.goal).toContain("علوم");
    expect(full.spoken).toContain("حازم");
  });
  it("server summary uses last Sat–Thu week activity", () => {
    const summary = weeklyChildSummary("hazem", "2026-12-12");
    expect(summary.weekFrom).toBe("2026-12-05");
    expect(summary.weekTo).toBe("2026-12-11");
    expect(summary.spoken.length).toBeGreaterThan(20);
  });
});

describe("new badge registry", () => {
  it("all ten features registered with 2026-12-09 launch, badge for two weeks", () => {
    const ids = ["saturday-test", "arabic-reading", "daily-math", "bedtime-flashcards",
      "family-monthly-goal", "mastery-map", "board-questions", "smart-reminder",
      "word-sprint", "weekly-voice-summary"];
    for (const id of ids) {
      expect(isFeatureNew(id, new Date(2026, 11, 9)), id).toBe(true);
      expect(isFeatureNew(id, new Date(2026, 11, 23)), id).toBe(true);
      expect(isFeatureNew(id, new Date(2026, 11, 24)), id).toBe(false);
    }
  });
});
