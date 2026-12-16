import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-teacher-migration-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
delete process.env.TEACHER_CLASSES;

import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import {
  createClass,
  createSchool,
  ensureTeacherClassesSchema,
  getTeacherDashboard,
  listTeacherClasses,
  requestJoin,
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

const NOW = new Date().toISOString();
const GRADE4 = "الصف الرابع الابتدائي";

/**
 * Phase-3 migration: a database created by phase 1/2 has
 * `classes.teacher_id UNIQUE` and no school_id. Seed exactly that shape
 * (old class + memberships + quiz link + event) BEFORE the schema ensure
 * runs, then prove the rebuild preserves everything and a second class
 * for the same teacher becomes possible.
 */
function seedPhase1Shape() {
  const db = getDb();
  db.prepare("UPDATE parents SET google_sub = 'sub-owner' WHERE id = 'parent-owner'").run();
  const insParent = db.prepare(
    "INSERT INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, ?, ?, 'active', ?, ?)"
  );
  insParent.run("teacher-old", "old@test.local", "أستاذ قديم", "teacher", NOW, NOW);
  insParent.run("parent-a", "a@test.local", "ولي أمر أ", "parent", NOW, NOW);
  const insChild = db.prepare(
    "INSERT INTO children (id, parent_id, name, grade_level, avatar, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  );
  insChild.run("kid-old-1", "parent-a", "حازم محمد", GRADE4, "🦁", NOW);
  insChild.run("kid-old-2", "parent-a", "حذيفة محمد", GRADE4, "🐯", NOW);

  // Verbatim phase-1 DDL for the tables that existed then.
  db.exec(`
    CREATE TABLE classes (
      id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL UNIQUE,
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
    CREATE TABLE class_quizzes (
      quiz_id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      created_at TEXT NOT NULL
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
  `);
  db.prepare(
    "INSERT INTO classes (id, teacher_id, name, subject, grade_level, join_code, code_active, created_at) VALUES ('cls-old', 'teacher-old', 'فصل قديم', 'رياضيات', ?, 'OLD234', 1, ?)"
  ).run(GRADE4, NOW);
  const insMember = db.prepare(
    "INSERT INTO class_members (id, class_id, child_id, status, parent_blocked, requested_at, decided_at) VALUES (?, 'cls-old', ?, ?, 0, ?, ?)"
  );
  insMember.run("cm-old-1", "kid-old-1", "approved", NOW, NOW);
  insMember.run("cm-old-2", "kid-old-2", "pending", NOW, null);
  db.prepare("INSERT INTO class_quizzes (quiz_id, class_id, created_at) VALUES ('quiz-old', 'cls-old', ?)").run(NOW);
  db.prepare(
    "INSERT INTO class_events (id, actor_type, actor_id, action, class_id, child_id, created_at) VALUES ('cev-old', 'teacher', 'teacher-old', 'class_created', 'cls-old', NULL, ?)"
  ).run(NOW);
}
seedPhase1Shape();

describe("phase 1 -> phase 3 classes migration", () => {
  it("rebuilds classes without teacher_id UNIQUE, preserving class + memberships", () => {
    ensureTeacherClassesSchema();
    const db = getDb();

    // Old class intact, school_id added as NULL.
    const cls = db.prepare("SELECT * FROM classes WHERE id = 'cls-old'").get() as Record<string, unknown>;
    expect(cls).toMatchObject({
      teacher_id: "teacher-old",
      name: "فصل قديم",
      subject: "رياضيات",
      join_code: "OLD234",
      code_active: 1,
      school_id: null,
    });
    // Memberships, quiz link and audit event untouched.
    const members = db
      .prepare("SELECT id, child_id, status FROM class_members WHERE class_id = 'cls-old' ORDER BY id")
      .all() as Array<Record<string, unknown>>;
    expect(members).toEqual([
      { id: "cm-old-1", child_id: "kid-old-1", status: "approved" },
      { id: "cm-old-2", child_id: "kid-old-2", status: "pending" },
    ]);
    expect(db.prepare("SELECT class_id FROM class_quizzes WHERE quiz_id = 'quiz-old'").get()).toEqual({
      class_id: "cls-old",
    });
    expect(db.prepare("SELECT COUNT(*) AS n FROM class_events WHERE class_id = 'cls-old'").get()).toEqual({ n: 1 });

    // No UNIQUE index left on teacher_id alone; join_code stays unique.
    const indexes = db.prepare("PRAGMA index_list(classes)").all() as unknown as Array<{
      name: string;
      unique: number;
    }>;
    const uniqueCols = indexes
      .filter((i) => i.unique)
      .map(
        (i) =>
          (db.prepare(`PRAGMA index_info("${i.name}")`).all() as unknown as Array<{ name: string }>).map(
            (c) => c.name
          )
      );
    expect(uniqueCols).not.toContainEqual(["teacher_id"]);
    expect(uniqueCols).toContainEqual(["join_code"]);

    // Without an approved school membership, Rule 3 blocks dashboard class work,
    // while preserving the migrated class row + memberships intact in DB.
    expect(getTeacherDashboard("teacher-old").class).toBeNull();
    expect(getTeacherDashboard("teacher-old").school_membership.status).toBe("none");
  });

  it("once approved in a school, legacy unlinked class can be attached via migration and second class created", () => {
    setTeacherClassesEnabled(true);
    const sc = createSchool({ id: "parent-owner" }, { name: "مدرسة قديمة", coordinatorId: "teacher-old" });
    if ("error" in sc) throw new Error(sc.error);
    // Re-running schema ensure attaches any legacy unlinked class of an approved member to their school.
    ensureTeacherClassesSchema(true);
    const dash = getTeacherDashboard("teacher-old");
    expect(dash.class?.id).toBe("cls-old");
    expect(dash.students.map((s) => s.first_name)).toEqual(["حازم"]);
    expect(dash.pending.map((s) => s.first_name)).toEqual(["حذيفة"]);

    const second = createClass(
      { id: "teacher-old" },
      { name: "فصل جديد", subject: "علوم", grade_level: GRADE4 }
    );
    if ("error" in second) throw new Error(second.error);
    expect(listTeacherClasses("teacher-old").map((c) => c.id)).toEqual(["cls-old", second.class.id]);
    // A new student can still join the migrated class with its old code.
    getDb()
      .prepare(
        "INSERT INTO children (id, parent_id, name, grade_level, avatar, created_at) VALUES ('kid-old-3', 'parent-a', 'سارة أحمد', ?, '🦊', ?)"
      )
      .run(GRADE4, NOW);
    expect(requestJoin("kid-old-3", "OLD234")).toMatchObject({ ok: true, status: "pending" });
  });

  it("ensure is idempotent on the migrated schema", () => {
    ensureTeacherClassesSchema(true);
    expect(listTeacherClasses("teacher-old")).toHaveLength(2);
  });
});
