import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file (getDb is lazy).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-book-selection-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import {
  closeDb,
  getDb,
  getDueWords,
  getFoldersWithStats,
  getReviewSummary,
  getWeakWords,
  searchStudyContent,
} from "../db";
import {
  duplicateSubjectBookNames,
  getBookSelection,
  normalizeBookName,
  setBookSelected,
} from "../book-selection";
import { visibleFolders } from "../learning";
import { listBooks } from "../homework-books";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

const now = new Date().toISOString();
const GRADE = "الصف الثاني الإعدادي"; // lib:m2

function seed() {
  const db = getDb();
  db.prepare(
    "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES ('bs-parent', 'bs@example.test', 'ولي أمر', 'parent', 'active', ?, ?)"
  ).run(now, now);
  const child = db.prepare(
    "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'bs-parent', ?, ?, ?)"
  );
  child.run("bs-reem", "ريم", GRADE, now);
  child.run("bs-hazem", "حازم", GRADE, now);

  const folder = db.prepare(
    `INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at, cover_book_id)
     VALUES (?, ?, 'lib:m2', ?, ?, ?, ?, '#146B5E', 'book', '', ?, ?, ?)`
  );
  folder.run("bs-grade", null, GRADE, "grade", "other", GRADE, 0, now, "");
  // Two independent science books in the shared grade library.
  folder.run("bs-sci-exam", "bs-grade", "العلوم — الامتحان", "subject", "science", GRADE, 1, now, "bs-pdf-exam");
  folder.run("bs-sci-adwaa", "bs-grade", "العلوم — الأضواء", "subject", "science", GRADE, 2, now, "");
  folder.run("bs-exam-unit", "bs-sci-exam", "وحدة الطاقة", "unit", "science", GRADE, 1, now, "");
  folder.run("bs-adwaa-unit", "bs-sci-adwaa", "وحدة الطاقة", "unit", "science", GRADE, 1, now, "");

  const word = db.prepare(
    "INSERT OR IGNORE INTO vocab_words (id, folder_id, word, meaning_ar, created_at) VALUES (?, ?, ?, ?, ?)"
  );
  word.run("bs-w-exam", "bs-exam-unit", "examenergy", "طاقة الامتحان", now);
  word.run("bs-w-adwaa", "bs-adwaa-unit", "adwaaenergy", "طاقة الأضواء", now);
  // Reem already progressed in the exam book; hiding must not erase it.
  db.prepare(
    `INSERT OR IGNORE INTO word_progress (child_id, word_id, mastery_level, correct_count, wrong_count, next_review_at, updated_at)
     VALUES ('bs-reem', 'bs-w-exam', 2, 3, 1, ?, ?)`
  ).run(new Date(Date.now() - 60_000).toISOString(), now);

  const book = db.prepare(
    `INSERT OR IGNORE INTO homework_books (id, parent_id, child_id, title, file_path, file_size, page_count, page_offset, created_at, library_id, subject_type, sha256, origin, original_name)
     VALUES (?, 'bs-parent', 'bs-reem', ?, ?, 1000, 50, 0, ?, 'lib:m2', 'science', ?, 'library', ?)`
  );
  book.run("bs-pdf-exam", "العلوم — الامتحان PDF", "bs-exam.pdf", now, "hash-exam", "exam.pdf");
  book.run("bs-pdf-extra", "علوم — مذكرة خارجية", "bs-extra.pdf", now, "hash-extra", "extra.pdf");
}

function scienceBooks(childId: string) {
  return getBookSelection(childId).find((g) => g.subjectType === "science")?.books || [];
}

describe("book selection («اختيار كتبي»)", () => {
  it("groups both science books under العلوم with checkboxes, all selected by default", () => {
    seed();
    const books = scienceBooks("bs-reem");
    expect(books.map((b) => b.name)).toContain("العلوم — الامتحان");
    expect(books.map((b) => b.name)).toContain("العلوم — الأضواء");
    // Unlinked library PDF gets its own checkbox; the cover-linked PDF does not.
    expect(books.map((b) => b.id)).toContain("bs-pdf-extra");
    expect(books.map((b) => b.id)).not.toContain("bs-pdf-exam");
    expect(books.every((b) => b.selected)).toBe(true);
  });

  it("unchecking is per-student: Reem hides الامتحان, Hazem still sees both", () => {
    seed();
    expect(setBookSelected("bs-reem", "subject", "bs-sci-exam", false)).toBe(true);

    const reem = scienceBooks("bs-reem");
    expect(reem.find((b) => b.id === "bs-sci-exam")?.selected).toBe(false);
    expect(reem.find((b) => b.id === "bs-sci-adwaa")?.selected).toBe(true);

    const hazem = scienceBooks("bs-hazem");
    expect(hazem.find((b) => b.id === "bs-sci-exam")?.selected).toBe(true);
    expect(hazem.find((b) => b.id === "bs-sci-adwaa")?.selected).toBe(true);

    // Plans/tasks source: visibleFolders excludes the book and its units for Reem only.
    const reemVisible = visibleFolders("bs-reem").map((f) => f.id);
    expect(reemVisible).not.toContain("bs-sci-exam");
    expect(reemVisible).not.toContain("bs-exam-unit");
    expect(reemVisible).toContain("bs-sci-adwaa");
    expect(visibleFolders("bs-hazem").map((f) => f.id)).toContain("bs-exam-unit");

    // موادي data: effective hidden flag reaches the unit too.
    const reemFolders = getFoldersWithStats("bs-reem");
    expect(reemFolders.find((f) => f.id === "bs-sci-exam")?.hidden).toBe(true);
    expect(reemFolders.find((f) => f.id === "bs-exam-unit")?.hidden).toBe(true);
    expect(reemFolders.find((f) => f.id === "bs-exam-unit")?.hidden_direct).toBe(false);
    expect(getFoldersWithStats("bs-hazem").find((f) => f.id === "bs-sci-exam")?.hidden).toBe(false);
  });

  it("hidden book leaks nowhere: search, weak words, due review, library", () => {
    seed();
    setBookSelected("bs-reem", "subject", "bs-sci-exam", false);

    expect(searchStudyContent("examenergy", "bs-reem").words).toHaveLength(0);
    expect(searchStudyContent("examenergy", "bs-hazem").words.length).toBeGreaterThan(0);
    expect(searchStudyContent("adwaaenergy", "bs-reem").words.length).toBeGreaterThan(0);

    expect(getWeakWords(50, "bs-reem").map((w) => w.id)).not.toContain("bs-w-exam");
    expect(getDueWords("bs-reem").map((w) => w.id)).not.toContain("bs-w-exam");
    expect(getReviewSummary("bs-reem").dueCount).toBe(0);

    // Library: the cover-linked PDF follows its book's checkbox for Reem only.
    expect(listBooks("bs-reem").map((b) => b.id)).not.toContain("bs-pdf-exam");
    expect(listBooks("bs-reem").map((b) => b.id)).toContain("bs-pdf-extra");
    expect(listBooks("bs-hazem").map((b) => b.id)).toContain("bs-pdf-exam");
    expect(listBooks("bs-reem", { includeHidden: true }).map((b) => b.id)).toContain("bs-pdf-exam");
  });

  it("unchecking a library PDF hides it for that student only", () => {
    seed();
    expect(setBookSelected("bs-reem", "pdf", "bs-pdf-extra", false)).toBe(true);
    expect(listBooks("bs-reem").map((b) => b.id)).not.toContain("bs-pdf-extra");
    expect(listBooks("bs-hazem").map((b) => b.id)).toContain("bs-pdf-extra");
    expect(scienceBooks("bs-reem").find((b) => b.id === "bs-pdf-extra")?.selected).toBe(false);
    setBookSelected("bs-reem", "pdf", "bs-pdf-extra", true);
    expect(listBooks("bs-reem").map((b) => b.id)).toContain("bs-pdf-extra");
  });

  it("re-checking brings the book back with progress intact", () => {
    seed();
    setBookSelected("bs-reem", "subject", "bs-sci-exam", false);
    expect(setBookSelected("bs-reem", "subject", "bs-sci-exam", true)).toBe(true);
    expect(visibleFolders("bs-reem").map((f) => f.id)).toContain("bs-exam-unit");
    const progress = getDb()
      .prepare("SELECT mastery_level, correct_count FROM word_progress WHERE child_id = 'bs-reem' AND word_id = 'bs-w-exam'")
      .get() as { mastery_level: number; correct_count: number };
    expect(progress).toEqual({ mastery_level: 2, correct_count: 3 });
    expect(searchStudyContent("examenergy", "bs-reem").words.length).toBeGreaterThan(0);
  });

  it("rejects ids that are not the student's own books", () => {
    seed();
    expect(setBookSelected("bs-reem", "subject", "bs-exam-unit", false)).toBe(false);
    expect(setBookSelected("bs-reem", "subject", "no-such-book", false)).toBe(false);
    expect(setBookSelected("bs-reem", "pdf", "bs-pdf-exam", false)).toBe(false);
  });

  it("a second book for the same subject needs a distinct name", () => {
    seed();
    expect(normalizeBookName("العلوم — الأضواء ")).toBe(normalizeBookName("العلوم — الاضواء"));
    const dupes = duplicateSubjectBookNames({
      parentId: "bs-grade",
      ownerId: "lib:m2",
      name: "العلوم — الامتحان",
    });
    expect(dupes).toEqual(["العلوم — الامتحان"]);
    expect(
      duplicateSubjectBookNames({ parentId: "bs-grade", ownerId: "lib:m2", name: "العلوم — سلاح التلميذ" })
    ).toEqual([]);
  });
});
