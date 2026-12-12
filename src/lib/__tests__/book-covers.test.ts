import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file (getDb is lazy).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-covers-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, getFoldersWithStats, closeDb } from "../db";
import {
  coverUrlForBook,
  ensureFolderCoverBackfill,
  linkBookCoverToFolder,
  matchCoverBook,
  normalizeBookName,
  sourceFileNameFromDescription,
  type CoverBookCandidate,
} from "../book-covers";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

const now = new Date().toISOString();

function book(partial: Partial<CoverBookCandidate> & { id: string }): CoverBookCandidate {
  return { title: "", original_name: "", library_id: "", subject_type: "", ...partial };
}

describe("book cover name matching", () => {
  it("extracts the source file name from a split subject description", () => {
    expect(
      sourceFileNameFromDescription("مقسم تلقائياً من سلاح التلميذ - علوم - 4 ابتدائي - ترم 1 - ذاكرولي.pdf")
    ).toBe("سلاح التلميذ - علوم - 4 ابتدائي - ترم 1 - ذاكرولي.pdf");
    expect(sourceFileNameFromDescription("مقسم تلقائياً من adwaa.pdf")).toBe("adwaa.pdf");
    expect(sourceFileNameFromDescription("وصف عادي")).toBe("");
    expect(sourceFileNameFromDescription("")).toBe("");
  });

  it("normalizes file names and titles to the same key", () => {
    expect(normalizeBookName("سلاح_التلميذ-دين_4ب.pdf")).toBe(normalizeBookName("سلاح التلميذ دين 4ب"));
    expect(normalizeBookName("C:\\books\\adwaa.pdf")).toBe("adwaa");
  });

  it("matches by original file name, preferring the same grade library", () => {
    const folder = {
      id: "subj-science",
      child_id: "lib:p4",
      subject_type: "science",
      description: "مقسم تلقائياً من سلاح التلميذ - علوم - 4 ابتدائي.pdf",
    };
    const books = [
      book({ id: "other-grade", original_name: "سلاح التلميذ - علوم - 4 ابتدائي.pdf", library_id: "lib:p5", subject_type: "science" }),
      book({ id: "same-grade", original_name: "سلاح التلميذ - علوم - 4 ابتدائي.pdf", library_id: "lib:p4", subject_type: "science" }),
      book({ id: "unrelated", original_name: "adwaa.pdf", library_id: "lib:p4", subject_type: "english" }),
    ];
    expect(matchCoverBook(folder, books)?.id).toBe("same-grade");
  });

  it("matches a religion book kept under a different subject label", () => {
    const folder = {
      id: "subj-religion",
      child_id: "lib:p4",
      subject_type: "arabic",
      description: "مقسم تلقائياً من سلاح_التلميذ_دين_4ب_الترم_الاول_2027_المتميزون.pdf",
    };
    const books = [
      book({
        id: "religion-book",
        title: "سلاح التلميذ دين 4ب الترم الاول 2027 المتميزون",
        library_id: "lib:p4",
        subject_type: "religion",
      }),
    ];
    expect(matchCoverBook(folder, books)?.id).toBe("religion-book");
  });

  it("falls back to lesson source names and returns null without a name match", () => {
    const folder = { id: "subj-x", child_id: "lib:p4", subject_type: "math", description: "" };
    const books = [book({ id: "math-book", original_name: "رياضيات.pdf", library_id: "lib:p4", subject_type: "math" })];
    expect(matchCoverBook(folder, books, ["رياضيات.pdf (ص 1-20)"])?.id).toBe("math-book");
    expect(matchCoverBook(folder, books, ["كتاب تاني.pdf (ص 1-9)"])).toBeNull();
    expect(matchCoverBook({ ...folder, description: "مقسم تلقائياً من مش موجود.pdf" }, books)).toBeNull();
  });

  it("builds the cover image URL from page 1 at cover size", () => {
    expect(coverUrlForBook("bk_abc")).toBe("/api/books/bk_abc/page/1?size=cover");
  });
});

describe("book cover backfill and linking", () => {
  function seed() {
    const db = getDb();
    db.prepare(
      "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES ('parent-cover', 'cover@example.test', 'ولي أمر', 'parent', 'active', ?, ?)"
    ).run(now, now);
    db.prepare(
      "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, created_at) VALUES ('child-cover', 'parent-cover', 'طفل', 'الصف الرابع الابتدائي', ?)"
    ).run(now);
    const folder = db.prepare(
      `INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at)
       VALUES (?, ?, 'lib:p4', ?, ?, ?, '', '#2457A7', 'book', ?, 0, ?)`
    );
    folder.run("grade-p4", null, "الصف الرابع الابتدائي", "grade", "other", "", now);
    folder.run("subj-english", "grade-p4", "English Primary 4 First Term", "subject", "english", "مقسم تلقائياً من adwaa.pdf", now);
    folder.run("unit-english-1", "subj-english", "Unit 1", "unit", "english", "الصفحات 1 إلى 20", now);
    folder.run("subj-nocover", "grade-p4", "مادة من غير كتاب", "subject", "science", "مقسم تلقائياً من مش موجود.pdf", now);
    db.prepare(
      `INSERT OR IGNORE INTO homework_books (id, parent_id, child_id, title, file_path, file_size, page_count, page_offset, created_at, library_id, subject_type, sha256, origin, original_name)
       VALUES ('bk_adwaa', 'parent-cover', 'child-cover', 'adwaa', 'adwaa.pdf', 100, 200, 0, ?, 'lib:p4', 'english', 'abc', 'source', 'adwaa.pdf')`
    ).run(now);
  }

  it("links existing split subjects to their kept PDF and leaves others icon-only", () => {
    seed();
    expect(ensureFolderCoverBackfill()).toBe(1);
    // Second call in the same process is a no-op.
    expect(ensureFolderCoverBackfill()).toBe(0);

    const folders = getFoldersWithStats("child-cover");
    const english = folders.find((f) => f.id === "subj-english");
    expect(english?.cover_book_id).toBe("bk_adwaa");
    expect(english?.cover_url).toBe("/api/books/bk_adwaa/page/1?size=cover");
    const noCover = folders.find((f) => f.id === "subj-nocover");
    expect(noCover?.cover_url).toBeNull();
  });

  it("links a newly uploaded book from its unit folder up to the subject", () => {
    seed();
    getDb()
      .prepare(
        `INSERT OR IGNORE INTO homework_books (id, parent_id, child_id, title, file_path, file_size, page_count, page_offset, created_at, library_id, subject_type, sha256, origin, original_name)
         VALUES ('bk_new', 'parent-cover', 'child-cover', 'new', 'new.pdf', 100, 50, 0, ?, 'lib:p4', 'english', 'def', 'source', 'new.pdf')`
      )
      .run(now);
    expect(linkBookCoverToFolder("unit-english-1", "bk_new")).toBe("subj-english");
    const row = getDb().prepare("SELECT cover_book_id FROM folders WHERE id = 'subj-english'").get() as {
      cover_book_id: string;
    };
    expect(row.cover_book_id).toBe("bk_new");
    expect(linkBookCoverToFolder("grade-p4", "bk_new")).toBeNull();
    expect(linkBookCoverToFolder("missing", "bk_new")).toBeNull();
  });
});
