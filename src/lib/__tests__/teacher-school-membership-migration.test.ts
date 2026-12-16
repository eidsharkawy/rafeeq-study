import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-school-membership-migration-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
delete process.env.TEACHER_CLASSES;

import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import {
  ensureTeacherClassesSchema,
  getApprovedSchoolMembership,
  getTeacherDashboard,
  listTeacherClasses,
  listTeacherSchools,
  setTeacherClassesEnabled,
} from "../teacher-classes";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
});

const T1 = "2026-01-10T10:00:00.000Z";
const T2 = "2026-02-10T10:00:00.000Z";
const T3 = "2026-03-10T10:00:00.000Z";
const GRADE4 = "الصف الرابع الابتدائي";

/**
 * Seed a legacy Phase-3 database BEFORE school-membership columns/constraints existed:
 * - `school_teachers` has NO id/status/requested_at/decided_at/decided_by/ended_at.
 * - `classes` has NO archived_at.
 * - `teacher-single` is in 1 school (`schl-1`) with 1 linked class + 1 unlinked class.
 * - `teacher-multi` is in 3 schools (`schl-1` at T1, `schl-2` at T2, `schl-3` at T3)
 *   with classes in both `schl-1` and `schl-2`.
 * - Student home data (`children`, `folders`, `words`) exists and must stay untouched.
 */
function seedLegacyPhase3Db() {
  const db = getDb();
  db.prepare("UPDATE parents SET google_sub = 'sub-owner' WHERE id = 'parent-owner'").run();
  const insParent = db.prepare(
    "INSERT INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, ?, ?, 'active', ?, ?)"
  );
  insParent.run("teacher-single", "single@test.local", "أستاذ واحد", "teacher", T1, T1);
  insParent.run("teacher-multi", "multi@test.local", "أستاذ متعدد", "teacher", T1, T1);
  insParent.run("parent-1", "p1@test.local", "ولي أمر", "parent", T1, T1);
  db.prepare(
    "INSERT INTO children (id, parent_id, name, grade_level, avatar, created_at) VALUES ('kid-1', 'parent-1', 'زياد محمد', ?, '🦁', ?)"
  ).run(GRADE4, T1);
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, created_at) VALUES ('f-home', NULL, 'kid-1', 'منزل', 'subject', 'math', ?, ?)"
  ).run(GRADE4, T1);
  db.prepare("INSERT INTO vocab_words (id, folder_id, word, meaning_ar, created_at) VALUES ('w-home', 'f-home', 'كلمة', 'معنى', ?)").run(T1);

  db.exec(`
    CREATE TABLE schools (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      coordinator_id TEXT NOT NULL,
      join_code TEXT NOT NULL UNIQUE,
      code_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE TABLE school_teachers (
      school_id TEXT NOT NULL,
      teacher_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'teacher' CHECK(role IN ('coordinator','teacher')),
      joined_at TEXT NOT NULL,
      PRIMARY KEY (school_id, teacher_id)
    );
    CREATE TABLE classes (
      id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL,
      school_id TEXT,
      name TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT '',
      grade_level TEXT NOT NULL DEFAULT '',
      join_code TEXT NOT NULL UNIQUE,
      code_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE TABLE class_members (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      child_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','removed')),
      parent_blocked INTEGER NOT NULL DEFAULT 0,
      requested_at TEXT NOT NULL,
      decided_at TEXT,
      parent_seen_at TEXT,
      UNIQUE(class_id, child_id)
    );
    CREATE TABLE class_events (
      id TEXT PRIMARY KEY,
      actor_type TEXT NOT NULL,
      actor_id TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      class_id TEXT NOT NULL DEFAULT '',
      child_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE class_quiz_schedules (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      title TEXT NOT NULL,
      cadence TEXT NOT NULL CHECK(cadence IN ('weekly','monthly')),
      weekday INTEGER,
      month_day INTEGER,
      subject_id TEXT NOT NULL DEFAULT '',
      unit_ids_json TEXT NOT NULL DEFAULT '[]',
      bank_count INTEGER NOT NULL DEFAULT 0,
      custom_json TEXT NOT NULL DEFAULT '[]',
      time_limit_min INTEGER,
      due_days INTEGER NOT NULL DEFAULT 3,
      active INTEGER NOT NULL DEFAULT 1,
      active_from_day TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  db.prepare("INSERT INTO schools VALUES ('schl-1', 'مدرسة أولى', 'teacher-single', 'AAA234', 1, ?)").run(T1);
  db.prepare("INSERT INTO schools VALUES ('schl-2', 'مدرسة تانية', 'teacher-multi', 'BBB234', 1, ?)").run(T2);
  db.prepare("INSERT INTO schools VALUES ('schl-3', 'مدرسة تالتة', 'teacher-multi', 'CCC234', 1, ?)").run(T3);

  db.prepare("INSERT INTO school_teachers VALUES ('schl-1', 'teacher-single', 'coordinator', ?)").run(T1);
  // Multi-school legacy teacher: earliest is schl-1 (T1), later are schl-2 (T2) and schl-3 (T3).
  db.prepare("INSERT INTO school_teachers VALUES ('schl-1', 'teacher-multi', 'teacher', ?)").run(T1);
  db.prepare("INSERT INTO school_teachers VALUES ('schl-2', 'teacher-multi', 'coordinator', ?)").run(T2);
  db.prepare("INSERT INTO school_teachers VALUES ('schl-3', 'teacher-multi', 'coordinator', ?)").run(T3);

  db.prepare("INSERT INTO classes VALUES ('cls-s1', 'teacher-single', 'schl-1', 'فصل مربوط', 'رياضيات', ?, 'CLS234', 1, ?)").run(GRADE4, T1);
  db.prepare("INSERT INTO classes VALUES ('cls-s2', 'teacher-single', NULL, 'فصل غير مربوط', 'علوم', ?, 'CLS235', 1, ?)").run(GRADE4, T2);
  db.prepare("INSERT INTO classes VALUES ('cls-m1', 'teacher-multi', 'schl-1', 'فصل في الأولى', 'عربي', ?, 'CLM234', 1, ?)").run(GRADE4, T1);
  db.prepare("INSERT INTO classes VALUES ('cls-m2', 'teacher-multi', 'schl-2', 'فصل في التانية', 'عربي', ?, 'CLM235', 1, ?)").run(GRADE4, T2);
  db.prepare("INSERT INTO class_members VALUES ('cm-1', 'cls-s1', 'kid-1', 'approved', 0, ?, ?, NULL)").run(T1, T1);
  db.prepare("INSERT INTO class_members VALUES ('cm-2', 'cls-m2', 'kid-1', 'approved', 0, ?, ?, NULL)").run(T2, T2);
}
seedLegacyPhase3Db();

describe("school-membership migration from legacy phase-3 data", () => {
  it("marks pre-existing members approved, reduces multi-school teacher to earliest, archives dropped-school classes without deleting data", () => {
    ensureTeacherClassesSchema(true);
    setTeacherClassesEnabled(true);
    const db = getDb();

    // Pre-existing single-school member becomes approved; both linked and legacy-unlinked classes keep working.
    expect(getApprovedSchoolMembership("teacher-single")).toMatchObject({
      school_id: "schl-1",
      role: "coordinator",
      status: "approved",
    });
    expect(listTeacherSchools("teacher-single")).toHaveLength(1);
    expect(listTeacherClasses("teacher-single").map((c) => c.id)).toEqual(["cls-s1", "cls-s2"]);
    expect(getTeacherDashboard("teacher-single", "cls-s1").students.map((s) => s.first_name)).toEqual(["زياد"]);

    // Multi-school legacy teacher keeps ONLY earliest (schl-1); schl-2 and schl-3 are marked 'removed'.
    expect(getApprovedSchoolMembership("teacher-multi")).toMatchObject({
      school_id: "schl-1",
      status: "approved",
    });
    const multiRows = db
      .prepare("SELECT school_id, status, ended_at FROM school_teachers WHERE teacher_id = 'teacher-multi' ORDER BY school_id")
      .all() as Array<{ school_id: string; status: string; ended_at: string | null }>;
    expect(multiRows.map((r) => [r.school_id, r.status])).toEqual([
      ["schl-1", "approved"],
      ["schl-2", "removed"],
      ["schl-3", "removed"],
    ]);
    expect(multiRows[1].ended_at).toBeTruthy();
    expect(multiRows[2].ended_at).toBeTruthy();

    // Multi-school teacher's class in schl-1 keeps working; class in schl-2 is archived (preserved, not deleted).
    expect(listTeacherClasses("teacher-multi").map((c) => c.id)).toEqual(["cls-m1"]);
    const m2 = db.prepare("SELECT archived_at, code_active FROM classes WHERE id = 'cls-m2'").get() as {
      archived_at: string | null;
      code_active: number;
    };
    expect(m2.archived_at).toBeTruthy();
    expect(m2.code_active).toBe(0);

    // Zero data loss: accounts, classes, class_members, and student home data are all preserved.
    expect((db.prepare("SELECT COUNT(*) AS n FROM classes").get() as { n: number }).n).toBe(4);
    expect((db.prepare("SELECT COUNT(*) AS n FROM class_members").get() as { n: number }).n).toBe(2);
    expect(db.prepare("SELECT word FROM vocab_words WHERE id = 'w-home'").get()).toEqual({ word: "كلمة" });

    // Partial unique index enforces one-active-school at SQLite level.
    expect(() =>
      db
        .prepare(
          "INSERT INTO school_teachers (id, school_id, teacher_id, role, status, joined_at) VALUES ('sm-dup', 'schl-2', 'teacher-single', 'teacher', 'approved', ?)"
        )
        .run(T3)
    ).toThrow(/UNIQUE/i);
  });

  it("running migration twice is a complete no-op", () => {
    const db = getDb();
    const beforeTeachers = db
      .prepare("SELECT id, school_id, teacher_id, role, status, joined_at, requested_at, decided_at, ended_at FROM school_teachers ORDER BY school_id, teacher_id")
      .all();
    const beforeClasses = db
      .prepare("SELECT id, teacher_id, school_id, code_active, archived_at FROM classes ORDER BY id")
      .all();

    ensureTeacherClassesSchema(true);

    const afterTeachers = db
      .prepare("SELECT id, school_id, teacher_id, role, status, joined_at, requested_at, decided_at, ended_at FROM school_teachers ORDER BY school_id, teacher_id")
      .all();
    const afterClasses = db
      .prepare("SELECT id, teacher_id, school_id, code_active, archived_at FROM classes ORDER BY id")
      .all();

    expect(afterTeachers).toEqual(beforeTeachers);
    expect(afterClasses).toEqual(beforeClasses);
  });
});
