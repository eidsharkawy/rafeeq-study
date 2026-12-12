import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file (getDb is lazy).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-other-sources-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { addLessonSource, getDb, getFoldersWithStats, closeDb } from "../db";
import {
  OTHER_SOURCES_UNIT_NAME,
  ensureOtherSourcesUnit,
  findOtherSourcesUnit,
  findSubjectAncestor,
  isOtherSourcesUnit,
  resolveSourceTargetFolder,
} from "../other-sources";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

const now = new Date().toISOString();

function seed() {
  const db = getDb();
  const folder = db.prepare(
    `INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at)
     VALUES (?, ?, 'lib:p4', ?, ?, ?, 'الصف الرابع الابتدائي', '#2457A7', 'book', '', ?, ?)`
  );
  folder.run("os-grade", null, "الصف الرابع الابتدائي", "grade", "other", 0, now);
  folder.run("os-subj", "os-grade", "العلوم", "subject", "science", 0, now);
  folder.run("os-unit-1", "os-subj", "الوحدة الأولى", "unit", "science", 1, now);
  folder.run("os-unit-2", "os-subj", "الوحدة الثانية", "unit", "science", 2, now);
  folder.run("os-lesson-1", "os-unit-1", "درس الطاقة", "unit", "science", 1, now);
}

describe("other sources unit", () => {
  it("does not create an empty unit before any extra upload", () => {
    seed();
    expect(findOtherSourcesUnit("os-subj")).toBeNull();
    const children = getFoldersWithStats().filter((f) => f.parent_id === "os-subj");
    expect(children.map((f) => f.name)).not.toContain(OTHER_SOURCES_UNIT_NAME);
  });

  it("creates the unit once under the subject, from subject, unit, or lesson", () => {
    seed();
    expect(findSubjectAncestor("os-lesson-1")?.id).toBe("os-subj");
    const fromLesson = ensureOtherSourcesUnit("os-lesson-1");
    expect(fromLesson?.name).toBe(OTHER_SOURCES_UNIT_NAME);
    expect(fromLesson?.parent_id).toBe("os-subj");
    expect(fromLesson?.kind).toBe("unit");
    expect(fromLesson?.subject_type).toBe("science");
    expect(fromLesson && isOtherSourcesUnit(fromLesson)).toBe(true);

    // Every later extra upload reuses the same unit, whatever entry point.
    expect(ensureOtherSourcesUnit("os-subj")?.id).toBe(fromLesson?.id);
    expect(ensureOtherSourcesUnit("os-unit-2")?.id).toBe(fromLesson?.id);
    expect(ensureOtherSourcesUnit(fromLesson!.id)?.id).toBe(fromLesson?.id);
    const units = getDb()
      .prepare("SELECT COUNT(*) AS c FROM folders WHERE parent_id = 'os-subj' AND name = ?")
      .get(OTHER_SOURCES_UNIT_NAME) as { c: number };
    expect(units.c).toBe(1);
  });

  it("routes extra sources to the other unit and explicit choices to the lesson", () => {
    seed();
    const other = resolveSourceTargetFolder("os-unit-1", true);
    expect(other?.name).toBe(OTHER_SOURCES_UNIT_NAME);
    const explicit = resolveSourceTargetFolder("os-lesson-1", false);
    expect(explicit?.id).toBe("os-lesson-1");

    const src = addLessonSource(other!.id, "صفحات مصوّرة", "image", "نص إضافي", "parent");
    expect(src.folder_id).toBe(other!.id);
    // Original units keep none of the extra source.
    const inOriginal = getDb()
      .prepare(
        "SELECT COUNT(*) AS c FROM lesson_sources WHERE folder_id IN ('os-unit-1', 'os-unit-2', 'os-lesson-1')"
      )
      .get() as { c: number };
    expect(inOriginal.c).toBe(0);
    // The unit shows in the subject's children with its own stats.
    const child = getFoldersWithStats().find((f) => f.id === other!.id);
    expect(child?.parent_id).toBe("os-subj");
  });

  it("returns null for a grade folder with no subject ancestor", () => {
    seed();
    expect(ensureOtherSourcesUnit("os-grade")).toBeNull();
    expect(resolveSourceTargetFolder("os-grade", true)).toBeNull();
  });
});
