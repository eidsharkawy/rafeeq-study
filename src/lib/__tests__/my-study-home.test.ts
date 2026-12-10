import { describe, expect, it } from "vitest";
import {
  buildQuickChips,
  buildTodayTasks,
  parseHomeTab,
  pickPrimaryTask,
  pickSeasonTask,
  splitVisibleTasks,
  type TodayTasksInput,
} from "../my-study-home";

const base: TodayTasksInput = {
  quizzes: [],
  quizzesAllDone: false,
  planItems: [],
  planEmptyLabel: null,
  finals: null,
  midyear: null,
  review: null,
  words: null,
  challenge: null,
};

const quiz = (id: string, overdue: boolean, status = "pending") => ({
  assignment_id: id,
  title: `اختبار ${id}`,
  subject_name: "علوم",
  total: 10,
  status,
  overdue,
  dueLabel: overdue ? "فات الموعد" : null,
});

const planItem = (id: string, done = false, overdue = false) => ({
  id,
  lessonName: `درس ${id}`,
  subjectName: "رياضيات",
  overdue,
  done,
  href: `/folder/${id}`,
  actionLabel: "ابدأ",
});

describe("parseHomeTab", () => {
  it("defaults to today and accepts the three tabs", () => {
    expect(parseHomeTab(null)).toBe("today");
    expect(parseHomeTab("")).toBe("today");
    expect(parseHomeTab("subjects")).toBe("subjects");
    expect(parseHomeTab("#progress")).toBe("progress");
    expect(parseHomeTab("whatever")).toBe("today");
  });
});

describe("pickPrimaryTask priority", () => {
  it("overdue parent quiz beats plan, finals and review", () => {
    const { pending } = buildTodayTasks({
      ...base,
      quizzes: [quiz("a", false), quiz("b", true)],
      planItems: [planItem("p1")],
      finals: { subjectName: "علوم", count: 6, done: false, focusLabel: null },
      review: { count: 12, minutes: 5, finishedToday: false, reviewedToday: 0 },
    });
    expect(pickPrimaryTask(pending)?.id).toBe("quiz-b");
  });

  it("plan beats finals and review when no quiz is overdue", () => {
    const { pending } = buildTodayTasks({
      ...base,
      quizzes: [quiz("a", false)],
      planItems: [planItem("p1")],
      finals: { subjectName: "علوم", count: 6, done: false, focusLabel: null },
      review: { count: 12, minutes: 5, finishedToday: false, reviewedToday: 0 },
    });
    expect(pickPrimaryTask(pending)?.id).toBe("plan-p1");
  });

  it("finals beats due review; review beats a not-yet-due quiz fallback order", () => {
    const withFinals = buildTodayTasks({
      ...base,
      finals: { subjectName: "علوم", count: 6, done: false, focusLabel: null },
      review: { count: 12, minutes: 5, finishedToday: false, reviewedToday: 0 },
    });
    expect(pickPrimaryTask(withFinals.pending)?.id).toBe("season-finals");

    const reviewOnly = buildTodayTasks({
      ...base,
      quizzes: [quiz("a", false)],
      review: { count: 3, minutes: 2, finishedToday: false, reviewedToday: 0 },
    });
    expect(pickPrimaryTask(reviewOnly.pending)?.id).toBe("daily-review");
  });

  it("falls back to quiz, then words, then challenge; null when all clear", () => {
    const quizOnly = buildTodayTasks({ ...base, quizzes: [quiz("a", false, "started")] });
    expect(pickPrimaryTask(quizOnly.pending)?.actionLabel).toBe("كمّل");

    const wordsOnly = buildTodayTasks({
      ...base,
      words: { total: 5, learned: 2, isFriday: false, unitName: "Unit 5" },
      challenge: { eligible: 1, doneCount: 0, startedCount: 0, isFriday: false },
    });
    expect(pickPrimaryTask(wordsOnly.pending)?.id).toBe("words-of-the-day");

    const clear = buildTodayTasks({
      ...base,
      review: { count: 0, minutes: 0, finishedToday: true, reviewedToday: 9 },
    });
    // Only the mock-exam shortcut is left, and it is never the primary action.
    expect(pickPrimaryTask(clear.pending)).toBeNull();
  });
});

describe("buildTodayTasks grouping", () => {
  it("orders pending by priority and folds finished items into done", () => {
    const { pending, done } = buildTodayTasks({
      ...base,
      quizzes: [quiz("a", false)],
      planItems: [planItem("p1", true), planItem("p2")],
      finals: { subjectName: "علوم", count: 6, done: true, focusLabel: null },
      review: { count: 4, minutes: 3, finishedToday: false, reviewedToday: 1 },
      words: { total: 5, learned: 5, isFriday: false, unitName: null },
      challenge: { eligible: 2, doneCount: 1, startedCount: 0, isFriday: false },
    });
    expect(pending.map((t) => t.id)).toEqual([
      "quiz-a",
      "plan-p2",
      "daily-review",
      "daily-challenge",
      "mock-exam",
    ]);
    expect(done.map((t) => t.id)).toEqual(["plan-p1", "season-finals", "words-of-the-day"]);
  });

  it("keeps every old link reachable", () => {
    const { pending, done } = buildTodayTasks({
      ...base,
      quizzesAllDone: true,
      planEmptyLabel: "النهارده إجازة من الخطة 🌿",
      review: { count: 0, minutes: 0, finishedToday: false, reviewedToday: 0 },
      challenge: { eligible: 1, doneCount: 1, startedCount: 0, isFriday: false },
    });
    const hrefs = [...pending, ...done].map((t) => t.href);
    expect(hrefs).toContain("/quizzes");
    expect(hrefs).toContain("/daily-review");
    expect(hrefs).toContain("/challenges");
    expect(hrefs).toContain("/exam");
  });

  it("hides the challenge on Friday and when not eligible", () => {
    const friday = buildTodayTasks({
      ...base,
      challenge: { eligible: 1, doneCount: 0, startedCount: 0, isFriday: true },
    });
    expect(friday.pending.map((t) => t.id)).toEqual(["mock-exam"]);
    const none = buildTodayTasks({
      ...base,
      challenge: { eligible: 0, doneCount: 0, startedCount: 0, isFriday: false },
    });
    expect(none.pending.map((t) => t.id)).toEqual(["mock-exam"]);
  });
});

describe("pickSeasonTask (finals OR midyear, never both)", () => {
  const finalsPending = { subjectName: "علوم", count: 6, done: false, focusLabel: null };
  const finalsDone = { ...finalsPending, done: true };
  const midyearUpcoming = { state: "upcoming" as const, count: 0, done: false, message: "جاية" };
  const midyearPending = { state: "scheduled" as const, count: 6, done: false, message: "مجموعة" };
  const midyearDone = { state: "scheduled" as const, count: 6, done: true, message: "خلصت" };

  it("pending finals hides the upcoming break plan", () => {
    expect(pickSeasonTask(finalsPending, midyearUpcoming)?.id).toBe("season-finals");
  });
  it("pending break set shows once finals are done", () => {
    expect(pickSeasonTask(finalsDone, midyearPending)?.id).toBe("season-midyear");
  });
  it("done finals shows as done instead of the upcoming note", () => {
    const t = pickSeasonTask(finalsDone, midyearUpcoming);
    expect(t?.id).toBe("season-finals");
    expect(t?.done).toBe(true);
  });
  it("break note shows alone and folds as information", () => {
    const t = pickSeasonTask(null, midyearUpcoming);
    expect(t?.id).toBe("season-midyear");
    expect(t?.done).toBe(true);
    expect(pickSeasonTask(null, midyearDone)?.done).toBe(true);
  });
  it("nothing seasonal when both are off", () => {
    expect(pickSeasonTask(null, { state: "disabled", count: 0, done: false, message: "" })).toBeNull();
    expect(pickSeasonTask(null, null)).toBeNull();
  });
});

describe("buildQuickChips", () => {
  it("only includes chips that have content", () => {
    expect(buildQuickChips({ reviewCount: 0, challenge: null, weakWordsCount: 0 })).toEqual([]);
    const chips = buildQuickChips({
      reviewCount: 7,
      challenge: { eligible: 1, doneCount: 0, startedCount: 0, isFriday: false },
      weakWordsCount: 53,
    });
    expect(chips.map((c) => c.id)).toEqual(["review", "challenge", "weak-words"]);
    expect(chips[0].label).toContain("7");
    expect(chips[2].href).toBe("/weak-words");
  });
  it("drops the challenge chip on Friday or when finished", () => {
    expect(
      buildQuickChips({
        reviewCount: 0,
        challenge: { eligible: 1, doneCount: 1, startedCount: 0, isFriday: false },
        weakWordsCount: 0,
      })
    ).toEqual([]);
    expect(
      buildQuickChips({
        reviewCount: 0,
        challenge: { eligible: 1, doneCount: 0, startedCount: 0, isFriday: true },
        weakWordsCount: 0,
      })
    ).toEqual([]);
  });
});

describe("splitVisibleTasks", () => {
  it("simple density shows three, full density six, rest folded", () => {
    const tasks = [1, 2, 3, 4, 5, 6, 7];
    expect(splitVisibleTasks(tasks, true)).toEqual({ visible: [1, 2, 3], folded: [4, 5, 6, 7] });
    expect(splitVisibleTasks(tasks, false)).toEqual({ visible: [1, 2, 3, 4, 5, 6], folded: [7] });
    expect(splitVisibleTasks([1, 2], true).folded).toEqual([]);
    expect(splitVisibleTasks([1, 2, 3, 4], false).folded).toEqual([]);
  });
});
