import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file (getDb is lazy).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-foundation-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { childMayAccessOwner,
  contentOwnerIdsForChild,
  getDb,
  getFoldersWithStats,
  parentMayAccessOwner,
  closeDb,
} from "../db";
import { ensureFoundationSeed } from "../foundation-seed";
import {
  FOUNDATION_ENGLISH_SUBJECT_ID,
  FOUNDATION_MATH_SUBJECT_ID,
  FOUNDATION_ROOT_ID,
} from "../foundation";
import { FOUNDATION_LIBRARY_ID, GRADE_OPTIONS } from "../grades";
import { childMayUseTimesTables, getTimesFocus, getTimesState, setTimesFocus } from "../times-tables";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

const now = new Date().toISOString();

function seedChild(id: string, grade: string, parentId = "parent-foundation-test") {
  getDb()
    .prepare(
      "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, ?, 'parent', 'active', ?, ?)"
    )
    .run(parentId, `${parentId}@example.test`, "ولي أمر اختبار", now, now);
  getDb()
    .prepare(
      "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, ?, ?, ?, ?)"
    )
    .run(id, parentId, "طفل اختبار", grade, now);
}

function count(sql: string, ...params: unknown[]): number {
  const row = getDb().prepare(sql).get(...(params as never[])) as { n: number };
  return row.n;
}

describe("foundation library availability", () => {
  it("is visible and accessible to children of every grade", () => {
    for (const [i, grade] of GRADE_OPTIONS.entries()) {
      const childId = `child-foundation-${i}`;
      seedChild(childId, grade.value);
      expect(contentOwnerIdsForChild(childId)).toContain(FOUNDATION_LIBRARY_ID);
      expect(childMayAccessOwner(FOUNDATION_LIBRARY_ID, childId)).toBe(true);
      const folders = getFoldersWithStats(childId);
      const ids = folders.map((f) => f.id);
      expect(ids).toContain(FOUNDATION_ROOT_ID);
      expect(ids).toContain(FOUNDATION_ENGLISH_SUBJECT_ID);
      expect(ids).toContain(FOUNDATION_MATH_SUBJECT_ID);
    }
  });

  it("is open to any parent (editing/deleting stays owner-only in the route)", () => {
    seedChild("child-foundation-parent", "KG1", "parent-foundation-other");
    expect(parentMayAccessOwner(FOUNDATION_LIBRARY_ID, "parent-foundation-other")).toBe(true);
    expect(parentMayAccessOwner(FOUNDATION_LIBRARY_ID, null)).toBe(false);
    expect(childMayAccessOwner(FOUNDATION_LIBRARY_ID, null)).toBe(false);
  });
});

describe("foundation seed content", () => {
  it("creates both subjects with their units under one root", () => {
    const root = getDb()
      .prepare("SELECT * FROM folders WHERE id = ?")
      .get(FOUNDATION_ROOT_ID) as Record<string, unknown>;
    expect(root.name).toBe("التأسيس");
    expect(root.kind).toBe("grade");
    expect(root.child_id).toBe(FOUNDATION_LIBRARY_ID);

    const subjects = getDb()
      .prepare("SELECT * FROM folders WHERE parent_id = ? ORDER BY sort_order")
      .all(FOUNDATION_ROOT_ID) as Array<Record<string, unknown>>;
    expect(subjects.map((s) => [s.id, s.name, s.kind, s.subject_type])).toEqual([
      [FOUNDATION_ENGLISH_SUBJECT_ID, "تأسيس اللغة الإنجليزية", "subject", "english"],
      [FOUNDATION_MATH_SUBJECT_ID, "تأسيس الرياضيات", "subject", "math"],
    ]);

    expect(count("SELECT COUNT(*) AS n FROM folders WHERE parent_id = ?", FOUNDATION_ENGLISH_SUBJECT_ID)).toBe(8);
    expect(count("SELECT COUNT(*) AS n FROM folders WHERE parent_id = ?", FOUNDATION_MATH_SUBJECT_ID)).toBe(6);
  });

  it("seeds cards, practice questions and unit-quiz questions for both subjects", () => {
    // English: 80 cards, 96 practice + 64 quiz. Math: 60 cards, 72 practice + 60 quiz.
    expect(count("SELECT COUNT(*) AS n FROM study_cards WHERE folder_id LIKE 'foundation-english-%'")).toBe(80);
    expect(count("SELECT COUNT(*) AS n FROM study_cards WHERE folder_id LIKE 'foundation-math-%'")).toBe(60);
    expect(count("SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'foundation-english-%-q-%'")).toBe(96);
    expect(count("SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'foundation-english-%-quiz-%'")).toBe(64);
    expect(count("SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'foundation-math-%-q-%'")).toBe(72);
    expect(count("SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'foundation-math-%-quiz-%'")).toBe(60);
  });

  it("normalizes true_false to صح/خطأ and fill to fill_blank", () => {
    const tf = getDb()
      .prepare(
        "SELECT DISTINCT options_json, correct_answer FROM questions WHERE folder_id LIKE 'foundation-%' AND question_type = 'true_false'"
      )
      .all() as Array<{ options_json: string; correct_answer: string }>;
    expect(tf.length).toBeGreaterThan(0);
    for (const row of tf) {
      expect(JSON.parse(row.options_json)).toEqual(["صح", "خطأ"]);
      expect(["صح", "خطأ"]).toContain(row.correct_answer);
    }
    expect(
      count(
        "SELECT COUNT(*) AS n FROM questions WHERE folder_id LIKE 'foundation-%' AND question_type NOT IN ('mcq','true_false','fill_blank')"
      )
    ).toBe(0);
  });

  it("puts explanation and worked examples in each unit's lesson summary", () => {
    expect(count("SELECT COUNT(*) AS n FROM lesson_summaries WHERE folder_id LIKE 'foundation-%'")).toBe(14);
    const row = getDb()
      .prepare("SELECT content_json FROM lesson_summaries WHERE folder_id = 'foundation-math-addition_subtraction'")
      .get() as { content_json: string };
    const content = JSON.parse(row.content_json);
    expect(content.kind).toBe("math");
    expect(content.idea).toContain("الجمع");
    expect(content.examples).toHaveLength(3);
    expect(content.examples[0].steps.length).toBeGreaterThan(0);
    expect(content.check).toHaveLength(3);

    const enRow = getDb()
      .prepare("SELECT content_json FROM lesson_summaries WHERE folder_id = 'foundation-english-prepositions'")
      .get() as { content_json: string };
    const en = JSON.parse(enRow.content_json);
    expect(en.kind).toBe("english");
    expect(en.vocab).toHaveLength(10);
    expect(en.examples).toHaveLength(6);
    expect(en.rules.length).toBeGreaterThan(0);

    const para = getDb()
      .prepare("SELECT content_json FROM lesson_summaries WHERE folder_id = 'foundation-english-paragraph-writing'")
      .get() as { content_json: string };
    const paraContent = JSON.parse(para.content_json);
    expect(paraContent.idea).toContain("البرجراف");
    expect(paraContent.vocab).toHaveLength(10);
    expect(paraContent.examples).toHaveLength(6);
    expect(paraContent.rules.map((r: { name: string }) => r.name)).toContain("Topic sentence");
    expect(
      count("SELECT COUNT(*) AS n FROM questions WHERE folder_id = 'foundation-english-paragraph-writing'")
    ).toBe(20);
  });

  it("is idempotent and never overwrites a parent edit", () => {
    const before = {
      folders: count("SELECT COUNT(*) AS n FROM folders WHERE child_id = ?", FOUNDATION_LIBRARY_ID),
      cards: count("SELECT COUNT(*) AS n FROM study_cards WHERE folder_id LIKE 'foundation-%'"),
      questions: count("SELECT COUNT(*) AS n FROM questions WHERE folder_id LIKE 'foundation-%'"),
      summaries: count("SELECT COUNT(*) AS n FROM lesson_summaries WHERE folder_id LIKE 'foundation-%'"),
    };
    getDb()
      .prepare("UPDATE study_cards SET front = 'تعديل ولي الأمر' WHERE id = 'foundation-math-place_value-card-1'")
      .run();
    ensureFoundationSeed(getDb());
    ensureFoundationSeed(getDb());
    expect(count("SELECT COUNT(*) AS n FROM folders WHERE child_id = ?", FOUNDATION_LIBRARY_ID)).toBe(before.folders);
    expect(count("SELECT COUNT(*) AS n FROM study_cards WHERE folder_id LIKE 'foundation-%'")).toBe(before.cards);
    expect(count("SELECT COUNT(*) AS n FROM questions WHERE folder_id LIKE 'foundation-%'")).toBe(before.questions);
    expect(count("SELECT COUNT(*) AS n FROM lesson_summaries WHERE folder_id LIKE 'foundation-%'")).toBe(before.summaries);
    const card = getDb()
      .prepare("SELECT front FROM study_cards WHERE id = 'foundation-math-place_value-card-1'")
      .get() as { front: string };
    expect(card.front).toBe("تعديل ولي الأمر");
  });
});

describe("times tables moved into foundation math", () => {
  it("keeps progress, focus and certificate untouched by the foundation seed", () => {
    const childId = "child-foundation-times";
    seedChild(childId, "الصف الرابع الابتدائي");
    setTimesFocus(childId, 7);
    const d = getDb();
    d.prepare(
      "INSERT OR REPLACE INTO tt_progress (child_id, table_n, steps_done, mastered, best_accuracy, best_avg_ms, mastered_at, updated_at) VALUES (?, 2, 4, 1, 1, 2000, ?, ?)"
    ).run(childId, now, now);
    d.prepare(
      "INSERT OR REPLACE INTO tt_facts (child_id, a, b, attempts, wrong, review_stage, next_review_at, last_seen_at) VALUES (?, 2, 3, 3, 1, 1, ?, ?)"
    ).run(childId, now, now);
    d.prepare("INSERT OR IGNORE INTO tt_certificates (child_id, earned_at) VALUES (?, ?)").run(childId, now);

    ensureFoundationSeed(getDb());

    expect(getTimesFocus(childId)).toBe(7);
    const state = getTimesState(childId);
    expect(state.masteredCount).toBe(1);
    expect(state.certificate.earned).toBe(true);
    expect(count("SELECT COUNT(*) AS n FROM tt_facts WHERE child_id = ?", childId)).toBe(1);
  });

  it("keeps the current primary/preparatory eligibility", () => {
    seedChild("child-foundation-kg", "KG2");
    seedChild("child-foundation-prep", "الصف الثاني الإعدادي");
    seedChild("child-foundation-sec", "الصف الثاني الثانوي");
    expect(childMayUseTimesTables("child-foundation-kg")).toBe(false);
    expect(childMayUseTimesTables("child-foundation-prep")).toBe(true);
    expect(childMayUseTimesTables("child-foundation-sec")).toBe(false);
  });

  it("shows TimesHub in the foundation math folder, not on the home page, and keeps old routes", () => {
    const home = fs.readFileSync(path.join(process.cwd(), "src/app/page.tsx"), "utf8");
    const folderPage = fs.readFileSync(path.join(process.cwd(), "src/app/folder/[id]/page.tsx"), "utf8");
    expect(home).not.toContain("<TimesHub");
    expect(folderPage).toContain("isFoundationMathSubjectId(folder.id)");
    expect(folderPage).toContain("<TimesHub />");
    expect(fs.existsSync(path.join(process.cwd(), "src/app/times-tables/page.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "src/app/times-tables/[mode]/page.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "src/app/api/times-tables/route.ts"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "src/app/api/times-tables/report/route.ts"))).toBe(true);
  });
});
