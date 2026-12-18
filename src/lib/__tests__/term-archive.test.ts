import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file (getDb is lazy).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-term-archive-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import {
  archivedFolderIds,
  closeDb,
  effectiveHiddenFolderIds,
  getChildTermState,
  getDb,
  getFoldersWithStats,
  searchStudyContent,
  setFolderHidden,
} from "../db";
import { getBookSelection, setBookSelected } from "../book-selection";
import { bookVisibleToChild, listBooks } from "../homework-books";
import { visibleFolders } from "../learning";
import { getMistakeNotebook } from "../eight-ideas";
import { gameSubjectsForChild, goldenSubjectsForChild } from "../game3d";
import { applyParentTermAction, getParentTermsView } from "../terms-parent";
import { groupByTerm, isTermArchived, normalizeTerm } from "../term-core";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient file lock
  }
});

const now = new Date().toISOString();
const GRADE = "الصف الثاني الإعدادي"; // lib:m2
const PARENT = "ta-parent";

function seed() {
  const db = getDb();
  db.prepare(
    "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, 'ta@example.test', 'ولي أمر', 'parent', 'active', ?, ?)"
  ).run(PARENT, now, now);
  const child = db.prepare(
    "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, ?, ?, ?, ?)"
  );
  child.run("ta-hazem", PARENT, "حازم", GRADE, now);
  child.run("ta-reem", PARENT, "ريم", GRADE, now);

  const folder = db.prepare(
    `INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at, cover_book_id, term)
     VALUES (?, ?, ?, ?, ?, ?, ?, '#146B5E', 'book', '', ?, ?, ?, ?)`
  );
  folder.run("ta-grade", null, "lib:m2", GRADE, "grade", "other", GRADE, 0, now, "", "general");
  // Term-one science book + unit + question + word.
  folder.run("ta-sci1", "ta-grade", "lib:m2", "العلوم — الامتحان", "subject", "science", GRADE, 1, now, "ta-pdf1", "first");
  folder.run("ta-sci1-unit", "ta-sci1", "lib:m2", "وحدة الطاقة", "unit", "science", GRADE, 1, now, "", "first");
  // Term-two science book.
  folder.run("ta-sci2", "ta-grade", "lib:m2", "العلوم ترم ثانٍ — الأضواء", "subject", "science", GRADE, 2, now, "", "second");
  folder.run("ta-sci2-unit", "ta-sci2", "lib:m2", "وحدة الضوء", "unit", "science", GRADE, 1, now, "", "first");
  // General (year-round) subject.
  folder.run("ta-general", "ta-grade", "lib:m2", "مهارات عامة", "subject", "other", GRADE, 3, now, "", "general");

  const q = db.prepare(
    `INSERT OR IGNORE INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at)
     VALUES (?, ?, 'mcq', ?, '["أ","ب"]', 'أ', '', 1, ?)`
  );
  q.run("ta-q1", "ta-sci1-unit", "سؤال ترم أول فريد زقزقة", now);
  q.run("ta-q2", "ta-sci2-unit", "سؤال ترم ثانٍ فريد بلبلة", now);

  db.prepare(
    `INSERT OR IGNORE INTO vocab_words (id, folder_id, word, meaning_ar, created_at)
     VALUES ('ta-w1', 'ta-sci1-unit', 'zebrauniq', 'حمار وحشي', ?)`
  ).run(now);

  const book = db.prepare(
    `INSERT OR IGNORE INTO homework_books (id, parent_id, child_id, title, file_path, file_size, page_count, page_offset, created_at, library_id, subject_type, term)
     VALUES (?, ?, 'ta-hazem', ?, ?, 1000, 10, 0, ?, 'lib:m2', 'science', ?)`
  );
  book.run("ta-pdf1", PARENT, "علوم الامتحان PDF", "ta-pdf1.pdf", now, "first");
  book.run("ta-pdf2", PARENT, "علوم الأضواء ترم ثانٍ PDF", "ta-pdf2.pdf", now, "second");

  // History that must never move: XP + a mistake in the term-one book.
  db.prepare(
    "INSERT INTO xp_events (child_id, kind, xp, ref, day, created_at) VALUES ('ta-hazem', 'quiz', 50, 'ta', '2026-12-18', ?)"
  ).run(now);
}
seed();

const xpOf = (childId: string) =>
  (getDb().prepare("SELECT COALESCE(SUM(xp),0) AS n FROM xp_events WHERE child_id = ?").get(childId) as { n: number }).n;

describe("term core", () => {
  it("normalizes and archives only first term after the switch", () => {
    expect(normalizeTerm("second")).toBe("second");
    expect(normalizeTerm("bogus")).toBe("first");
    expect(isTermArchived("first", { currentTerm: 1, showFirstTerm: false })).toBe(false);
    expect(isTermArchived("second", { currentTerm: 1, showFirstTerm: false })).toBe(false);
    expect(isTermArchived("first", { currentTerm: 2, showFirstTerm: false })).toBe(true);
    expect(isTermArchived("first", { currentTerm: 2, showFirstTerm: true })).toBe(false);
    expect(isTermArchived("general", { currentTerm: 2, showFirstTerm: false })).toBe(false);
    expect(isTermArchived("second", { currentTerm: 2, showFirstTerm: false })).toBe(false);
    const groups = groupByTerm([{ t: "second" as const }, { t: "first" as const }], (x) => x.t);
    expect(groups.map((g) => g.term)).toEqual(["first", "second"]);
  });

  it("migration defaults: existing students start in term one, foundation is general", () => {
    expect(getChildTermState("ta-hazem")).toEqual({ currentTerm: 1, showFirstTerm: false });
    const foundation = getDb()
      .prepare("SELECT DISTINCT term FROM folders WHERE child_id = 'lib:foundation'")
      .all() as Array<{ term: string }>;
    expect(foundation).toEqual([{ term: "general" }]);
  });
});

describe("before the switch", () => {
  it("both terms visible and grouped; nothing archived", () => {
    expect(archivedFolderIds("ta-hazem").size).toBe(0);
    const folders = getFoldersWithStats("ta-hazem");
    const sci1 = folders.find((f) => f.id === "ta-sci1")!;
    const sci2unit = folders.find((f) => f.id === "ta-sci2-unit")!;
    expect(sci1).toMatchObject({ term: "first", archived: false });
    // Unit inherits its subject book's term even though its stored term is first.
    expect(sci2unit.term).toBe("second");
    expect(listBooks("ta-hazem").map((b) => b.id).sort()).toEqual(["ta-pdf1", "ta-pdf2"]);
    const choices = getBookSelection("ta-hazem").flatMap((g) => g.books.map((b) => b.id));
    expect(choices).toContain("ta-sci1");
    expect(choices).toContain("ta-sci2");
  });
});

describe("after «بدء الترم الثاني» for one student", () => {
  it("archives term one everywhere for that student only; general/foundation stay", () => {
    const res = applyParentTermAction(PARENT, { action: "start-second-term", childId: "ta-hazem" });
    expect(res).toMatchObject({ ok: true });

    const archived = archivedFolderIds("ta-hazem");
    expect(archived.has("ta-sci1")).toBe(true);
    expect(archived.has("ta-sci1-unit")).toBe(true);
    expect(archived.has("ta-sci2")).toBe(false);
    expect(archived.has("ta-general")).toBe(false);
    expect([...archived].some((id) => id.startsWith("foundation"))).toBe(false);

    // موادي data: archived flag set, choice-hidden untouched.
    const folders = getFoldersWithStats("ta-hazem");
    expect(folders.find((f) => f.id === "ta-sci1")).toMatchObject({ archived: true, hidden: false });
    expect(folders.find((f) => f.id === "ta-sci2")).toMatchObject({ archived: false });

    // Library + direct book link.
    expect(listBooks("ta-hazem").map((b) => b.id)).toEqual(["ta-pdf2"]);
    const pdf1 = listBooks("ta-hazem", { includeHidden: true }).find((b) => b.id === "ta-pdf1")!;
    expect(bookVisibleToChild(pdf1, "ta-hazem")).toBe(false);

    // Search never surfaces archived content.
    expect(searchStudyContent("زقزقة", "ta-hazem").cards).toHaveLength(0);
    expect(searchStudyContent("zebrauniq", "ta-hazem").words).toHaveLength(0);

    // Tasks/plans/mistakes gate (visibleFolders) excludes archived.
    const visible = visibleFolders("ta-hazem").map((f) => f.id);
    expect(visible).not.toContain("ta-sci1");
    expect(visible).not.toContain("ta-sci1-unit");
    expect(visible).toContain("ta-sci2");
    expect(visible).toContain("ta-general");

    // Game subjects exclude archived, keep second + general + foundation.
    const game = gameSubjectsForChild("ta-hazem").map((s) => s.id);
    expect(game).not.toContain("ta-sci1");
    expect(game).toContain("ta-sci2");
    expect(goldenSubjectsForChild("ta-hazem").map((s) => s.id)).not.toContain("ta-sci1");

    // «اختيار كتبي» stays inside the visible term and cannot toggle archived.
    const choices = getBookSelection("ta-hazem").flatMap((g) => g.books.map((b) => b.id));
    expect(choices).not.toContain("ta-sci1");
    expect(choices).toContain("ta-sci2");
    expect(setBookSelected("ta-hazem", "subject", "ta-sci1", true)).toBe(false);

    // Sibling in same grade/term one is unaffected.
    expect(archivedFolderIds("ta-reem").size).toBe(0);
    expect(listBooks("ta-reem").map((b) => b.id).sort()).toEqual(["ta-pdf1", "ta-pdf2"]);
    expect(visibleFolders("ta-reem").map((f) => f.id)).toContain("ta-sci1");

    // History untouched.
    expect(xpOf("ta-hazem")).toBe(50);
  });

  it("mistake notebook hides archived questions but keeps the record", () => {
    const db = getDb();
    db.exec(`CREATE TABLE IF NOT EXISTS mistake_notebook (
      child_id TEXT NOT NULL, question_id TEXT NOT NULL, folder_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open', wrong_count INTEGER NOT NULL DEFAULT 0,
      correct_streak INTEGER NOT NULL DEFAULT 0, last_wrong_at TEXT, last_correct_at TEXT,
      mastered_at TEXT, updated_at TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (child_id, question_id))`);
    db.prepare(
      `INSERT OR IGNORE INTO mistake_notebook (child_id, question_id, folder_id, status, wrong_count, updated_at)
       VALUES ('ta-hazem', 'ta-q1', 'ta-sci1-unit', 'open', 2, ?)`
    ).run(now);
    const nb = getMistakeNotebook("ta-hazem") as { items?: Array<{ question_id?: string; id?: string }> };
    const ids = (nb.items || []).map((i) => i.question_id || i.id);
    expect(ids).not.toContain("ta-q1");
    // Record still in DB (history), just not surfaced.
    const row = db.prepare("SELECT COUNT(*) AS n FROM mistake_notebook WHERE child_id='ta-hazem'").get() as { n: number };
    expect(row.n).toBe(1);
  });

  it("«اختيار كتبي» hidden choice is independent of archiving", () => {
    setFolderHidden("ta-hazem", "ta-sci2", true);
    const folders = getFoldersWithStats("ta-hazem");
    expect(folders.find((f) => f.id === "ta-sci2")).toMatchObject({ hidden: true, archived: false });
    expect(effectiveHiddenFolderIds("ta-hazem", { includeArchived: false }).has("ta-sci1")).toBe(false);
    setFolderHidden("ta-hazem", "ta-sci2", false);
  });

  it("«إظهار الترم الأول» temporarily restores, then hides again", () => {
    expect(applyParentTermAction(PARENT, { action: "show-first-term", childId: "ta-hazem", show: true })).toMatchObject({ ok: true });
    expect(archivedFolderIds("ta-hazem").size).toBe(0);
    expect(listBooks("ta-hazem").map((b) => b.id).sort()).toEqual(["ta-pdf1", "ta-pdf2"]);
    expect(applyParentTermAction(PARENT, { action: "show-first-term", childId: "ta-hazem", show: false })).toMatchObject({ ok: true });
    expect(archivedFolderIds("ta-hazem").has("ta-sci1")).toBe(true);
  });

  it("reverting the switch restores everything; XP unchanged throughout", () => {
    expect(applyParentTermAction(PARENT, { action: "revert-term", childId: "ta-hazem" })).toMatchObject({ ok: true });
    expect(getChildTermState("ta-hazem")).toEqual({ currentTerm: 1, showFirstTerm: false });
    expect(archivedFolderIds("ta-hazem").size).toBe(0);
    expect(visibleFolders("ta-hazem").map((f) => f.id)).toContain("ta-sci1");
    expect(xpOf("ta-hazem")).toBe(50);
  });
});

describe("parent classification + grade switch + permissions", () => {
  it("classifies subject/book, foundation locked to general", () => {
    expect(applyParentTermAction(PARENT, { action: "set-folder-term", folderId: "ta-general", term: "second" })).toMatchObject({ ok: true });
    expect(applyParentTermAction(PARENT, { action: "set-book-term", bookId: "ta-pdf2", term: "general" })).toMatchObject({ ok: true });
    const view = getParentTermsView(PARENT);
    expect(view.subjects.find((s) => s.id === "ta-general")?.term).toBe("second");
    expect(view.books.find((b) => b.id === "ta-pdf2")?.term).toBe("general");
    const foundation = view.subjects.filter((s) => s.locked);
    expect(foundation.length).toBeGreaterThan(0);
    expect(foundation.every((s) => s.term === "general")).toBe(true);
    // Restore for other assertions.
    applyParentTermAction(PARENT, { action: "set-folder-term", folderId: "ta-general", term: "general" });
    applyParentTermAction(PARENT, { action: "set-book-term", bookId: "ta-pdf2", term: "second" });
  });

  it("grade switch moves every child of that grade; other parent cannot act", () => {
    expect(applyParentTermAction("someone-else", { action: "start-second-term", childId: "ta-hazem" })).toMatchObject({ status: 400 });
    expect(applyParentTermAction(PARENT, { action: "start-second-term", gradeLevel: GRADE })).toMatchObject({ ok: true });
    expect(getChildTermState("ta-hazem").currentTerm).toBe(2);
    expect(getChildTermState("ta-reem").currentTerm).toBe(2);
    expect(applyParentTermAction(PARENT, { action: "revert-term", gradeLevel: GRADE })).toMatchObject({ ok: true });
    expect(getChildTermState("ta-reem").currentTerm).toBe(1);
  });
});
