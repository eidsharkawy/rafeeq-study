import crypto from "node:crypto";
import { getChildById, getDb, getSetting, libraryIdForChild, setSetting } from "./db";
import { canonicalGradeValue, GRADE_OPTIONS } from "./grades";
import { dayKey } from "./dates";
import {
  createParentQuiz,
  ensureParentQuizzesSchema,
  getParentQuizDetail,
  getQuizOptions,
  listParentQuizzes,
  type CreateQuizInput,
  type CustomQuestionInput,
} from "./parent-quizzes";

/**
 * Teacher classes (phases 1-3): up to MAX_CLASSES_PER_TEACHER classes per
 * teacher, optional school entity (coordinator + school join code + school
 * honor board + aggregate class comparisons), students join with a
 * code + teacher approval, the parent is notified and can withdraw/block at
 * any time, and the teacher only ever sees class data (first name + avatar +
 * grade + class-quiz results) — never home activity, total XP, the mistake
 * notebook, the library, family data, or the parent's email.
 *
 * Additive only: four new tables, created lazily (same pattern as
 * parent-quizzes). Class quizzes reuse parent-quizzes with the teacher as
 * the quiz owner, linked through class_quizzes.
 *
 * Feature flag: OFF by default. Env TEACHER_CLASSES=1 or the app setting
 * `teacher_classes_enabled` = "1" (owner toggles it in the admin tab).
 * Withdrawal/unblock stay available even if the flag is switched off later,
 * so a parent can always pull their child out.
 */

export const TEACHER_CLASSES_SETTING = "teacher_classes_enabled";

export function teacherClassesEnabled(): boolean {
  const env = (process.env.TEACHER_CLASSES || "").trim().toLowerCase();
  if (env === "1" || env === "true") return true;
  return getSetting(TEACHER_CLASSES_SETTING) === "1";
}

export function teacherClassesFlagSource(): "env" | "setting" | "off" {
  const env = (process.env.TEACHER_CLASSES || "").trim().toLowerCase();
  if (env === "1" || env === "true") return "env";
  return getSetting(TEACHER_CLASSES_SETTING) === "1" ? "setting" : "off";
}

export function setTeacherClassesEnabled(on: boolean) {
  setSetting(TEACHER_CLASSES_SETTING, on ? "1" : "0");
}

export const TEACHER_CLASSES_DDL = `
  CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    teacher_id TEXT NOT NULL,
    school_id TEXT,
    name TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    grade_level TEXT NOT NULL DEFAULT '',
    join_code TEXT NOT NULL UNIQUE,
    code_active INTEGER NOT NULL DEFAULT 1,
    archived_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS schools (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    coordinator_id TEXT NOT NULL,
    join_code TEXT NOT NULL UNIQUE,
    code_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS school_teachers (
    id TEXT UNIQUE,
    school_id TEXT NOT NULL,
    teacher_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'teacher' CHECK(role IN ('coordinator','teacher')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn','removed','left')),
    joined_at TEXT NOT NULL,
    requested_at TEXT,
    decided_at TEXT,
    decided_by TEXT,
    ended_at TEXT,
    PRIMARY KEY (school_id, teacher_id)
  );
  CREATE INDEX IF NOT EXISTS idx_school_teachers_teacher ON school_teachers(teacher_id);
  CREATE TABLE IF NOT EXISTS class_members (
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
  CREATE INDEX IF NOT EXISTS idx_class_members_class ON class_members(class_id, status);
  CREATE INDEX IF NOT EXISTS idx_class_members_child ON class_members(child_id, status);
  CREATE TABLE IF NOT EXISTS class_quizzes (
    quiz_id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_class_quizzes_class ON class_quizzes(class_id);
  CREATE TABLE IF NOT EXISTS class_events (
    id TEXT PRIMARY KEY,
    actor_type TEXT NOT NULL,
    actor_id TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    class_id TEXT NOT NULL DEFAULT '',
    child_id TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_class_events_class ON class_events(class_id, created_at);
  CREATE TABLE IF NOT EXISTS class_quiz_schedules (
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
  CREATE INDEX IF NOT EXISTS idx_class_schedules_class ON class_quiz_schedules(class_id, active);
  CREATE TABLE IF NOT EXISTS class_schedule_runs (
    id TEXT PRIMARY KEY,
    schedule_id TEXT NOT NULL,
    class_id TEXT NOT NULL,
    period_key TEXT NOT NULL,
    occurrence_day TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('created','skipped_empty')),
    quiz_id TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(schedule_id, period_key)
  );
  CREATE TABLE IF NOT EXISTS class_competitions (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL,
    quiz_id TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_class_competitions_class ON class_competitions(class_id, starts_at);
  CREATE TABLE IF NOT EXISTS class_certificates (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL,
    child_id TEXT NOT NULL,
    title TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_class_certificates_class ON class_certificates(class_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_class_certificates_child ON class_certificates(child_id, created_at);
`;

export const MAX_CLASSES_PER_TEACHER = 10;
export const MAX_SCHOOLS_PER_COORDINATOR = 1;
export const NO_APPROVED_SCHOOL_ERROR = "لازم تكون عضو معتمد في مدرسة الأول عشان تستخدم ميزات المدرس";

/**
 * Phase-3 + school-membership migration (additive, no data loss):
 * 1) Phase 1 created `classes.teacher_id UNIQUE` (one class per teacher) and
 *    no school_id. If that shape is found, rebuild `classes` in one
 *    transaction without the UNIQUE constraint and with school_id/archived_at.
 * 2) Guarded `ALTER TABLE classes ADD COLUMN archived_at TEXT`.
 */
function migrateClassesTable() {
  const d = getDb();
  const cols = d.prepare("PRAGMA table_info(classes)").all() as unknown as Array<{ name: string }>;
  if (!cols.length) return;
  const hasSchool = cols.some((c) => c.name === "school_id");
  const hasArchived = cols.some((c) => c.name === "archived_at");
  let teacherUnique = false;
  const indexes = d.prepare("PRAGMA index_list(classes)").all() as unknown as Array<{
    name: string;
    unique: number;
  }>;
  for (const idx of indexes) {
    if (!idx.unique) continue;
    const info = d.prepare(`PRAGMA index_info("${idx.name}")`).all() as unknown as Array<{ name: string }>;
    if (info.length === 1 && info[0].name === "teacher_id") teacherUnique = true;
  }
  if (!hasSchool || teacherUnique) {
    d.exec("BEGIN IMMEDIATE");
    try {
      d.exec(`
        DROP TABLE IF EXISTS classes_phase3;
        CREATE TABLE classes_phase3 (
          id TEXT PRIMARY KEY,
          teacher_id TEXT NOT NULL,
          school_id TEXT,
          name TEXT NOT NULL,
          subject TEXT NOT NULL DEFAULT '',
          grade_level TEXT NOT NULL DEFAULT '',
          join_code TEXT NOT NULL UNIQUE,
          code_active INTEGER NOT NULL DEFAULT 1,
          archived_at TEXT,
          created_at TEXT NOT NULL
        );
        INSERT INTO classes_phase3 (id, teacher_id, school_id, name, subject, grade_level, join_code, code_active, archived_at, created_at)
          SELECT id, teacher_id, ${hasSchool ? "school_id" : "NULL"}, name, subject, grade_level, join_code, code_active, ${hasArchived ? "archived_at" : "NULL"}, created_at FROM classes;
        DROP TABLE classes;
        ALTER TABLE classes_phase3 RENAME TO classes;
      `);
      d.exec("COMMIT");
    } catch (err) {
      try { d.exec("ROLLBACK"); } catch { /* ignore */ }
      throw err;
    }
    return;
  }
  if (!hasArchived) {
    d.exec("ALTER TABLE classes ADD COLUMN archived_at TEXT");
  }
}

/**
 * School-membership migration (additive, idempotent, zero data loss):
 * - Adds id, status (DEFAULT 'approved' so legacy members stay approved),
 *   requested_at, decided_at, decided_by, ended_at to pre-existing
 *   school_teachers tables via guarded ALTER TABLE.
 * - Backfills id / requested_at / decided_at where missing.
 * - Deduplicates any legacy teacher in multiple active schools: keeps the
 *   earliest membership (joined_at ASC, school_id ASC) and marks the rest
 *   'removed' while archiving classes belonging to those ended memberships
 *   (no accounts, classes, or student data are ever deleted).
 * - Links any unlinked (school_id IS NULL, non-archived) legacy classes of an
 *   approved school member to their one approved school so existing classes
 *   keep working.
 * - Creates partial UNIQUE index enforcing at most ONE pending/approved
 *   school per teacher at the SQLite constraint level.
 */
function migrateSchoolMemberships() {
  const d = getDb();
  const cols = d.prepare("PRAGMA table_info(school_teachers)").all() as unknown as Array<{ name: string }>;
  if (!cols.length) return;
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has("id")) d.exec("ALTER TABLE school_teachers ADD COLUMN id TEXT");
  if (!colNames.has("status")) {
    d.exec(
      "ALTER TABLE school_teachers ADD COLUMN status TEXT NOT NULL DEFAULT 'approved' CHECK(status IN ('pending','approved','rejected','withdrawn','removed','left'))"
    );
  }
  if (!colNames.has("requested_at")) d.exec("ALTER TABLE school_teachers ADD COLUMN requested_at TEXT");
  if (!colNames.has("decided_at")) d.exec("ALTER TABLE school_teachers ADD COLUMN decided_at TEXT");
  if (!colNames.has("decided_by")) d.exec("ALTER TABLE school_teachers ADD COLUMN decided_by TEXT");
  if (!colNames.has("ended_at")) d.exec("ALTER TABLE school_teachers ADD COLUMN ended_at TEXT");

  const missingIds = d
    .prepare("SELECT school_id, teacher_id FROM school_teachers WHERE id IS NULL OR id = ''")
    .all() as unknown as Array<{ school_id: string; teacher_id: string }>;
  if (missingIds.length) {
    const upd = d.prepare("UPDATE school_teachers SET id = ? WHERE school_id = ? AND teacher_id = ?");
    for (const r of missingIds) {
      upd.run(`sm-${crypto.randomUUID().slice(0, 12)}`, r.school_id, r.teacher_id);
    }
  }
  d.exec("UPDATE school_teachers SET requested_at = joined_at WHERE requested_at IS NULL");
  d.exec("UPDATE school_teachers SET decided_at = joined_at WHERE status = 'approved' AND decided_at IS NULL");

  // Deduplicate legacy multi-school teachers before creating the partial unique index.
  const dups = d
    .prepare(
      "SELECT teacher_id FROM school_teachers WHERE status IN ('pending','approved') GROUP BY teacher_id HAVING COUNT(*) > 1"
    )
    .all() as unknown as Array<{ teacher_id: string }>;
  if (dups.length) {
    const now = nowIso();
    d.exec("BEGIN IMMEDIATE");
    try {
      for (const { teacher_id } of dups) {
        const rows = d
          .prepare(
            `SELECT school_id, status FROM school_teachers
             WHERE teacher_id = ? AND status IN ('pending','approved')
             ORDER BY CASE WHEN status = 'approved' THEN 0 ELSE 1 END, joined_at ASC, school_id ASC`
          )
          .all(teacher_id) as unknown as Array<{ school_id: string; status: string }>;
        for (const extra of rows.slice(1)) {
          d.prepare(
            `UPDATE school_teachers
             SET status = 'removed', ended_at = ?, decided_at = COALESCE(decided_at, ?)
             WHERE school_id = ? AND teacher_id = ?`
          ).run(now, now, extra.school_id, teacher_id);
          d.prepare(
            `UPDATE classes SET archived_at = ?, code_active = 0
             WHERE teacher_id = ? AND school_id = ? AND archived_at IS NULL`
          ).run(now, teacher_id, extra.school_id);
          d.prepare(
            `UPDATE class_quiz_schedules SET active = 0
             WHERE class_id IN (SELECT id FROM classes WHERE teacher_id = ? AND school_id = ?)`
          ).run(teacher_id, extra.school_id);
          d.prepare(
            "INSERT INTO class_events (id, actor_type, actor_id, action, class_id, child_id, created_at) VALUES (?, 'system', ?, 'migration_dedup_removed', '', NULL, ?)"
          ).run(`cev-${crypto.randomUUID().slice(0, 12)}`, teacher_id, now);
        }
      }
      d.exec("COMMIT");
    } catch (err) {
      try { d.exec("ROLLBACK"); } catch { /* ignore */ }
      throw err;
    }
  }

  // Attach unlinked legacy classes of approved school members to their one approved school.
  d.exec(`
    UPDATE classes
    SET school_id = (
      SELECT st.school_id FROM school_teachers st
      WHERE st.teacher_id = classes.teacher_id AND st.status = 'approved'
      LIMIT 1
    )
    WHERE school_id IS NULL
      AND archived_at IS NULL
      AND EXISTS (
        SELECT 1 FROM school_teachers st
        WHERE st.teacher_id = classes.teacher_id AND st.status = 'approved'
      );
  `);

  d.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_school_teachers_id ON school_teachers(id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_school_teachers_one_active
      ON school_teachers(teacher_id)
      WHERE status IN ('pending','approved');
    CREATE INDEX IF NOT EXISTS idx_school_teachers_school_status
      ON school_teachers(school_id, status);
  `);
}

let schemaReady = false;
export function ensureTeacherClassesSchema(force = false) {
  if (schemaReady && !force) return;
  getDb().exec(TEACHER_CLASSES_DDL);
  migrateClassesTable();
  migrateSchoolMemberships();
  getDb().exec(`
    CREATE INDEX IF NOT EXISTS idx_classes_teacher ON classes(teacher_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_classes_school ON classes(school_id);
  `);
  schemaReady = true;
}
function db() {
  ensureTeacherClassesSchema();
  ensureParentQuizzesSchema();
  return getDb();
}

const nowIso = () => new Date().toISOString();
const cleanText = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Teachers and classmates only ever see a child's first name. */
export function firstNameOf(name: string): string {
  return cleanText(name, 80).split(" ")[0] || "طالب";
}

function logEvent(actorType: string, actorId: string, action: string, classId: string, childId: string | null) {
  db()
    .prepare(
      "INSERT INTO class_events (id, actor_type, actor_id, action, class_id, child_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    .run(`cev-${crypto.randomUUID().slice(0, 12)}`, actorType, actorId, action, classId, childId, nowIso());
}

interface ClassRow {
  id: string;
  teacher_id: string;
  school_id: string | null;
  name: string;
  subject: string;
  grade_level: string;
  join_code: string;
  code_active: number;
  archived_at: string | null;
  created_at: string;
}
interface MemberRow {
  id: string;
  class_id: string;
  child_id: string;
  status: string;
  parent_blocked: number;
  requested_at: string;
  decided_at: string | null;
  parent_seen_at: string | null;
}

function classesByTeacher(teacherId: string): ClassRow[] {
  const membership = getApprovedSchoolMembership(teacherId);
  if (!membership) return [];
  return db()
    .prepare(
      "SELECT * FROM classes WHERE teacher_id = ? AND school_id = ? AND archived_at IS NULL ORDER BY created_at ASC, id ASC"
    )
    .all(teacherId, membership.school_id) as unknown as ClassRow[];
}
/**
 * The teacher's selected class. Requires an approved school membership;
 * archived classes and classes from any other school or teacher resolve to null.
 * With an explicit classId it must be one of the teacher's OWN active classes
 * in their current approved school; without one, the oldest active class.
 */
function resolveTeacherClass(teacherId: string, classId?: string | null): ClassRow | null {
  const membership = getApprovedSchoolMembership(teacherId);
  if (!membership) return null;
  if (classId) {
    return (
      (db()
        .prepare(
          "SELECT * FROM classes WHERE id = ? AND teacher_id = ? AND school_id = ? AND archived_at IS NULL"
        )
        .get(classId, teacherId, membership.school_id) as unknown as ClassRow | undefined) || null
    );
  }
  return classesByTeacher(teacherId)[0] || null;
}
function classById(classId: string): ClassRow | null {
  return (
    (db().prepare("SELECT * FROM classes WHERE id = ?").get(classId) as unknown as ClassRow | undefined) || null
  );
}
function teacherName(teacherId: string): string {
  const row = db().prepare("SELECT name FROM parents WHERE id = ?").get(teacherId) as { name: string } | undefined;
  return row?.name || "المدرس";
}

// ============================================================================ join code

// No ambiguous characters (no I/L/O/0/1) so a code read off the board is exact.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function generateJoinCode(): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = "";
    for (let i = 0; i < 6; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    const taken =
      db().prepare("SELECT 1 AS x FROM classes WHERE join_code = ?").get(code) ||
      db().prepare("SELECT 1 AS x FROM schools WHERE join_code = ?").get(code);
    if (!taken) return code;
  }
  throw new Error("تعذر إنشاء كود انضمام");
}

export function normalizeJoinCode(raw: unknown): string {
  return String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

// Wrong-code throttling per student: 5 wrong tries in 15 minutes locks joining.
declare global {
  var __rafeeqClassJoinFailures: Map<string, { count: number; firstAt: number; lockedUntil: number }> | undefined;
}
function joinFailures() {
  if (!globalThis.__rafeeqClassJoinFailures) globalThis.__rafeeqClassJoinFailures = new Map();
  return globalThis.__rafeeqClassJoinFailures;
}
export function _resetJoinAttemptsForTests() {
  joinFailures().clear();
}

// ============================================================================ teacher: class

export function createClass(
  teacher: { id: string },
  input: { name: string; subject: string; grade_level: string; school_id?: string | null }
): { class: PublicClass } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const membership = getApprovedSchoolMembership(teacher.id);
  if (!membership) return { error: NO_APPROVED_SCHOOL_ERROR, code: "no_school" };
  const name = cleanText(input.name, 80);
  const subject = cleanText(input.subject, 60);
  const grade = canonicalGradeValue(cleanText(input.grade_level, 60));
  if (!name) return { error: "اكتب اسم الفصل" };
  if (!subject) return { error: "اكتب المادة" };
  if (!GRADE_OPTIONS.some((g) => g.value === grade)) return { error: "اختر صف الفصل" };
  if (classesByTeacher(teacher.id).length >= MAX_CLASSES_PER_TEACHER) {
    return { error: `وصلت للحد الأقصى: ${MAX_CLASSES_PER_TEACHER} فصول لكل مدرس` };
  }
  const requestedSchoolId = cleanText(input.school_id, 80) || membership.school_id;
  if (requestedSchoolId !== membership.school_id) {
    return { error: "المدرسة دي مش مدرستك المعتمدة", code: "forbidden" };
  }
  const id = `cls-${crypto.randomUUID().slice(0, 12)}`;
  db()
    .prepare(
      "INSERT INTO classes (id, teacher_id, school_id, name, subject, grade_level, join_code, code_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)"
    )
    .run(id, teacher.id, membership.school_id, name, subject, grade, generateJoinCode(), nowIso());
  logEvent("teacher", teacher.id, "class_created", id, null);
  return { class: publicClass(classById(id)!) };
}

export interface PublicClass {
  id: string;
  school_id: string | null;
  school_name: string | null;
  name: string;
  subject: string;
  grade_level: string;
  join_code: string;
  code_active: boolean;
  created_at: string;
}
function publicClass(c: ClassRow): PublicClass {
  return {
    id: c.id,
    school_id: c.school_id || null,
    school_name: c.school_id ? schoolById(c.school_id)?.name || null : null,
    name: c.name,
    subject: c.subject,
    grade_level: c.grade_level,
    join_code: c.join_code,
    code_active: c.code_active === 1,
    created_at: c.created_at,
  };
}

/** action: "deactivate" (cancel the code), "activate", or "rotate" (new code, active). */
export function updateJoinCode(
  teacherId: string,
  action: "deactivate" | "activate" | "rotate",
  classId?: string | null
): { class: PublicClass } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  if (!getApprovedSchoolMembership(teacherId)) return { error: NO_APPROVED_SCHOOL_ERROR, code: "no_school" };
  const cls = resolveTeacherClass(teacherId, classId);
  if (!cls) return { error: classId ? "الفصل ده مش من فصولك" : "معندكش فصل لسه" };
  if (action === "rotate") {
    db().prepare("UPDATE classes SET join_code = ?, code_active = 1 WHERE id = ?").run(generateJoinCode(), cls.id);
    logEvent("teacher", teacherId, "code_rotated", cls.id, null);
  } else if (action === "deactivate") {
    db().prepare("UPDATE classes SET code_active = 0 WHERE id = ?").run(cls.id);
    logEvent("teacher", teacherId, "code_deactivated", cls.id, null);
  } else {
    db().prepare("UPDATE classes SET code_active = 1 WHERE id = ?").run(cls.id);
    logEvent("teacher", teacherId, "code_activated", cls.id, null);
  }
  return { class: publicClass(classById(cls.id)!) };
}

// ============================================================================ membership flow

export type JoinResult =
  | { ok: true; status: "pending"; class_name: string; teacher_name: string }
  | { error: string; code: "invalid" | "locked" | "blocked" | "duplicate" | "already" | "flag_off" };

const GENERIC_CODE_ERROR = "الكود ده مش صحيح أو مش شغال. اتأكد منه وحاول تاني";

export function requestJoin(childId: string, rawCode: unknown): JoinResult {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const child = getChildById(childId);
  if (!child) return { error: GENERIC_CODE_ERROR, code: "invalid" };

  const fails = joinFailures();
  const entry = fails.get(childId);
  if (entry && entry.lockedUntil > Date.now()) {
    return { error: "محاولات كتير غلط. استنى شوية وحاول تاني", code: "locked" };
  }

  const code = normalizeJoinCode(rawCode);
  const cls =
    code.length === 6
      ? (db()
          .prepare("SELECT * FROM classes WHERE join_code = ? AND code_active = 1 AND archived_at IS NULL")
          .get(code) as unknown as ClassRow | undefined)
      : undefined;
  const activeClass =
    cls && (!cls.school_id || approvedSchoolMembershipFor(cls.school_id, cls.teacher_id)) ? cls : undefined;
  if (!activeClass) {
    // One generic message for unknown AND cancelled codes; count the failure.
    const now = Date.now();
    const e = !entry || now - entry.firstAt > 15 * 60_000 ? { count: 0, firstAt: now, lockedUntil: 0 } : entry;
    e.count += 1;
    if (e.count >= 5) {
      e.lockedUntil = now + 15 * 60_000;
      e.count = 0;
      e.firstAt = now;
    }
    fails.set(childId, e);
    return { error: GENERIC_CODE_ERROR, code: "invalid" };
  }
  fails.delete(childId);

  const existing = db()
    .prepare("SELECT * FROM class_members WHERE class_id = ? AND child_id = ?")
    .get(activeClass.id, childId) as unknown as MemberRow | undefined;
  if (existing?.parent_blocked === 1) {
    return { error: "الانضمام للفصل ده موقوف من ولي أمرك. كلمه الأول", code: "blocked" };
  }
  if (existing?.status === "approved") return { error: "أنت عضو في الفصل ده بالفعل 🎉", code: "already" };
  if (existing?.status === "pending") return { error: "طلبك وصل للمدرس ولسه في الانتظار", code: "duplicate" };

  const now = nowIso();
  if (existing) {
    // Rejected / removed (not parent-blocked) students may ask again.
    db()
      .prepare(
        "UPDATE class_members SET status = 'pending', requested_at = ?, decided_at = NULL, parent_seen_at = NULL WHERE id = ?"
      )
      .run(now, existing.id);
  } else {
    db()
      .prepare(
        "INSERT INTO class_members (id, class_id, child_id, status, parent_blocked, requested_at) VALUES (?, ?, ?, 'pending', 0, ?)"
      )
      .run(`cm-${crypto.randomUUID().slice(0, 12)}`, activeClass.id, childId, now);
  }
  logEvent("student", childId, "join_requested", activeClass.id, childId);
  return { ok: true, status: "pending", class_name: activeClass.name, teacher_name: teacherName(activeClass.teacher_id) };
}

export function decideMember(
  teacherId: string,
  memberId: string,
  approve: boolean,
  classId?: string | null
): { ok: true; status: string } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const membership = getApprovedSchoolMembership(teacherId);
  if (!membership) return { error: NO_APPROVED_SCHOOL_ERROR, code: "no_school" };
  const member = db()
    .prepare(
      `SELECT m.* FROM class_members m JOIN classes c ON c.id = m.class_id
       WHERE m.id = ? AND c.teacher_id = ? AND c.school_id = ? AND c.archived_at IS NULL ${classId ? "AND m.class_id = ?" : ""}`
    )
    .get(
      ...(classId
        ? [memberId, teacherId, membership.school_id, classId]
        : [memberId, teacherId, membership.school_id])
    ) as unknown as MemberRow | undefined;
  if (!member) return { error: "الطلب ده مش موجود في فصولك" };
  const cls = classById(member.class_id)!;
  if (member.status !== "pending") return { error: "الطلب ده اتقرر فيه قبل كده" };
  if (member.parent_blocked === 1 && approve) return { error: "ولي أمر الطالب موقف انضمامه للفصل" };
  const status = approve ? "approved" : "rejected";
  db()
    .prepare("UPDATE class_members SET status = ?, decided_at = ?, parent_seen_at = NULL WHERE id = ?")
    .run(status, nowIso(), member.id);
  logEvent("teacher", teacherId, approve ? "join_approved" : "join_rejected", cls.id, member.child_id);
  return { ok: true, status };
}

function memberOf(classId: string, childId: string): MemberRow | null {
  return (
    (db()
      .prepare("SELECT * FROM class_members WHERE class_id = ? AND child_id = ?")
      .get(classId, childId) as unknown as MemberRow | undefined) || null
  );
}

/** The student leaves (or cancels a pending request). They may ask again later. */
export function studentWithdraw(childId: string, classId: string): { ok: true } | { error: string } {
  const member = memberOf(classId, childId);
  if (!member || (member.status !== "approved" && member.status !== "pending")) {
    return { error: "أنت مش عضو في الفصل ده" };
  }
  db()
    .prepare("UPDATE class_members SET status = 'removed', decided_at = ? WHERE id = ?")
    .run(nowIso(), member.id);
  logEvent("student", childId, "student_withdrew", classId, childId);
  return { ok: true };
}

function parentOwnsChild(parentId: string, childId: string): boolean {
  const child = getChildById(childId);
  return Boolean(child && child.parent_id === parentId);
}

/**
 * Parent pulls their child out AND blocks re-joining this class until the
 * parent unblocks. Works even when the feature flag is off (safety exit).
 */
export function parentWithdraw(
  parentId: string,
  classId: string,
  childId: string
): { ok: true } | { error: string } {
  if (!parentOwnsChild(parentId, childId)) return { error: "الطفل ده مش من أولادك" };
  const member = memberOf(classId, childId);
  if (!member) return { error: "العضوية دي مش موجودة" };
  db()
    .prepare(
      `UPDATE class_members
       SET parent_blocked = 1,
           status = CASE WHEN status IN ('approved','pending') THEN 'removed' ELSE status END,
           decided_at = ?, parent_seen_at = ?
       WHERE id = ?`
    )
    .run(nowIso(), nowIso(), member.id);
  logEvent("parent", parentId, "parent_withdrew", classId, childId);
  return { ok: true };
}

export function parentUnblock(
  parentId: string,
  classId: string,
  childId: string
): { ok: true } | { error: string } {
  if (!parentOwnsChild(parentId, childId)) return { error: "الطفل ده مش من أولادك" };
  const member = memberOf(classId, childId);
  if (!member) return { error: "العضوية دي مش موجودة" };
  db().prepare("UPDATE class_members SET parent_blocked = 0 WHERE id = ?").run(member.id);
  logEvent("parent", parentId, "parent_unblocked", classId, childId);
  return { ok: true };
}

/** Parent dismisses the «your child joined» alert without withdrawing. */
export function parentMarkSeen(
  parentId: string,
  classId: string,
  childId: string
): { ok: true } | { error: string } {
  if (!parentOwnsChild(parentId, childId)) return { error: "الطفل ده مش من أولادك" };
  const member = memberOf(classId, childId);
  if (!member) return { error: "العضوية دي مش موجودة" };
  db().prepare("UPDATE class_members SET parent_seen_at = ? WHERE id = ?").run(nowIso(), member.id);
  return { ok: true };
}

// ============================================================================ class stats + honor

interface ClassQuizStat {
  done: number;
  average_pct: number | null;
  last_activity_at: string | null;
  points: number;
}

/** Class-only numbers per child: best score per class quiz, nothing from home. */
function classStatsByChild(classId: string): Map<string, ClassQuizStat> {
  const rows = db()
    .prepare(
      `SELECT a.child_id AS child_id, a.status AS status, a.score AS score, a.total AS total,
              a.finished_at AS finished_at,
              (SELECT MAX(att.score) FROM parent_quiz_attempts att WHERE att.assignment_id = a.id) AS best
       FROM parent_quiz_assignments a
       JOIN class_quizzes cq ON cq.quiz_id = a.quiz_id
       WHERE cq.class_id = ?`
    )
    .all(classId) as unknown as Array<{
    child_id: string;
    status: string;
    score: number;
    total: number;
    finished_at: string | null;
    best: number | null;
  }>;
  const acc = new Map<string, { done: number; pctSum: number; last: string | null; points: number }>();
  for (const r of rows) {
    if (r.status !== "done") continue;
    const cur = acc.get(r.child_id) || { done: 0, pctSum: 0, last: null, points: 0 };
    const best = Math.max(Number(r.score || 0), Number(r.best || 0));
    cur.done += 1;
    cur.points += best;
    cur.pctSum += Number(r.total) > 0 ? (best / Number(r.total)) * 100 : 0;
    if (r.finished_at && (!cur.last || r.finished_at > cur.last)) cur.last = r.finished_at;
    acc.set(r.child_id, cur);
  }
  const out = new Map<string, ClassQuizStat>();
  for (const [childId, v] of acc) {
    out.set(childId, {
      done: v.done,
      average_pct: v.done ? Math.round(v.pctSum / v.done) : null,
      last_activity_at: v.last,
      points: v.points,
    });
  }
  return out;
}

function approvedMembers(classId: string): MemberRow[] {
  return db()
    .prepare("SELECT * FROM class_members WHERE class_id = ? AND status = 'approved' ORDER BY decided_at ASC")
    .all(classId) as unknown as MemberRow[];
}

export interface HonorEntry {
  rank: number;
  first_name: string;
  avatar: string;
  class_points: number;
}

function honorBoard(classId: string): Array<HonorEntry & { child_id: string }> {
  const stats = classStatsByChild(classId);
  const entries = approvedMembers(classId).map((m) => {
    const child = getChildById(m.child_id);
    return {
      child_id: m.child_id,
      first_name: firstNameOf(child?.name || ""),
      avatar: child?.avatar || "🙂",
      class_points: stats.get(m.child_id)?.points || 0,
      average: stats.get(m.child_id)?.average_pct ?? -1,
    };
  });
  entries.sort(
    (a, b) => b.class_points - a.class_points || b.average - a.average || a.first_name.localeCompare(b.first_name, "ar")
  );
  return entries.map((e, i) => ({
    rank: i + 1,
    child_id: e.child_id,
    first_name: e.first_name,
    avatar: e.avatar,
    class_points: e.class_points,
  }));
}

// ============================================================================ teacher dashboard

export function listTeacherClasses(teacherId: string) {
  return classesByTeacher(teacherId).map((c) => {
    const counts = db()
      .prepare(
        `SELECT
           SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending
         FROM class_members WHERE class_id = ?`
      )
      .get(c.id) as { approved: number | null; pending: number | null };
    return {
      ...publicClass(c),
      students_count: Number(counts.approved || 0),
      pending_count: Number(counts.pending || 0),
    };
  });
}

export function getTeacherDashboard(teacherId: string, classId?: string | null) {
  const schoolMembershipState = getTeacherSchoolState(teacherId);
  const schools = listTeacherSchools(teacherId);
  if (schoolMembershipState.status !== "approved") {
    return {
      school_membership: schoolMembershipState,
      class: null,
      classes: [],
      schools: [],
      school_overview: null,
      pending: [],
      students: [],
      honor: [],
      quizzes: [],
      schedules: [],
      competitions: [],
      certificates: [],
      weekly_report: getTeacherWeeklyReport(teacherId),
    };
  }
  const cls = resolveTeacherClass(teacherId, classId);
  const classes = listTeacherClasses(teacherId);
  if (!cls)
    return {
      school_membership: schoolMembershipState,
      class: null,
      classes,
      schools,
      school_overview: schoolMembershipState.school_id
        ? getSchoolOverview(teacherId, schoolMembershipState.school_id)
        : null,
      pending: [],
      students: [],
      honor: [],
      quizzes: [],
      schedules: [],
      competitions: [],
      certificates: [],
      weekly_report: getTeacherWeeklyReport(teacherId),
    };
  // Lazy materialization of due scheduled quizzes (no cron).
  materializeClassSchedules(cls.id);
  ensureCompetitionAssignments(cls.id);
  const stats = classStatsByChild(cls.id);
  const pending = (
    db()
      .prepare("SELECT * FROM class_members WHERE class_id = ? AND status = 'pending' ORDER BY requested_at ASC")
      .all(cls.id) as unknown as MemberRow[]
  ).map((m) => {
    const child = getChildById(m.child_id);
    return {
      member_id: m.id,
      first_name: firstNameOf(child?.name || ""),
      avatar: child?.avatar || "🙂",
      grade_level: child?.grade_level || "",
      requested_at: m.requested_at,
    };
  });
  const students = approvedMembers(cls.id).map((m) => {
    const child = getChildById(m.child_id);
    const s = stats.get(m.child_id);
    return {
      member_id: m.id,
      first_name: firstNameOf(child?.name || ""),
      avatar: child?.avatar || "🙂",
      grade_level: child?.grade_level || "",
      class_quizzes_done: s?.done || 0,
      class_average_pct: s?.average_pct ?? null,
      last_class_activity_at: s?.last_activity_at ?? null,
      class_points: s?.points || 0,
    };
  });
  return {
    school_membership: schoolMembershipState,
    class: publicClass(cls),
    classes,
    schools,
    school_overview: cls.school_id ? getSchoolOverview(teacherId, cls.school_id) : null,
    pending,
    students,
    honor: honorBoard(cls.id).map(({ child_id: _childId, ...rest }) => rest),
    quizzes: listTeacherClassQuizzes(teacherId, cls.id),
    schedules: listQuizSchedules(teacherId, new Date(), cls.id),
    competitions: listTeacherCompetitions(teacherId, new Date(), cls.id),
    certificates: listTeacherCertificates(teacherId, cls.id),
    weekly_report: getTeacherWeeklyReport(teacherId, new Date(), cls.id),
  };
}

function classQuizIds(classId: string): Set<string> {
  const rows = db().prepare("SELECT quiz_id FROM class_quizzes WHERE class_id = ?").all(classId) as Array<{
    quiz_id: string;
  }>;
  return new Set(rows.map((r) => r.quiz_id));
}

/** The teacher's class quizzes only, students by first name, no child ids/XP. */
export function listTeacherClassQuizzes(teacherId: string, classId?: string | null) {
  const cls = resolveTeacherClass(teacherId, classId);
  if (!cls) return [];
  const ids = classQuizIds(cls.id);
  return listParentQuizzes(teacherId)
    .filter((q) => ids.has(q.id))
    .map((q) => ({
      ...q,
      children: q.children.map(({ child_id: _childId, name, ...rest }) => ({
        ...rest,
        first_name: firstNameOf(name),
      })),
    }));
}

export function getTeacherClassQuizDetail(teacherId: string, quizId: string, classId?: string | null) {
  const membership = getApprovedSchoolMembership(teacherId);
  if (!membership) return null;
  // The quiz must belong to one of the teacher's OWN active classes in their
  // current approved school; another teacher's or archived quiz is invisible.
  const owner = db()
    .prepare(
      `SELECT c.id AS class_id FROM class_quizzes cq JOIN classes c ON c.id = cq.class_id
       WHERE cq.quiz_id = ? AND c.teacher_id = ? AND c.school_id = ? AND c.archived_at IS NULL ${classId ? "AND c.id = ?" : ""}`
    )
    .get(
      ...(classId
        ? [quizId, teacherId, membership.school_id, classId]
        : [quizId, teacherId, membership.school_id])
    );
  if (!owner) return null;
  const detail = getParentQuizDetail(teacherId, quizId);
  if (!detail) return null;
  return {
    ...detail,
    children: detail.children.map(({ child_id: _childId, name, xp: _xp, ...rest }) => ({
      ...rest,
      first_name: firstNameOf(name),
    })),
  };
}

/**
 * Question-bank options for a class quiz, drawn from the library of the
 * class grade (a representative approved student). Bank questions need one
 * unified grade among the selected students; hand-written questions always
 * work, even with mixed grades.
 */
export function getTeacherQuizOptions(teacherId: string, classId?: string | null) {
  const cls = resolveTeacherClass(teacherId, classId);
  if (!cls) return { subjects: [], approved_count: 0, mixed_grades: false, bank_available: false };
  const approved = approvedMembers(cls.id);
  const libs = new Set(approved.map((m) => libraryIdForChild(m.child_id) || m.child_id));
  const mixed = libs.size > 1;
  return {
    subjects: approved.length && !mixed ? getQuizOptions(approved[0].child_id) : [],
    approved_count: approved.length,
    mixed_grades: mixed,
    bank_available: approved.length > 0 && !mixed,
  };
}

export interface CreateClassQuizInput {
  title: string;
  subjectId: string;
  unitIds: string[];
  bankCount: number;
  custom: CustomQuestionInput[];
  dueDate?: string | null;
  timeLimitMin?: number | null;
  /** Member ids to assign; empty/omitted = every approved student. */
  memberIds?: string[];
  /** Target class; must be one of the teacher's own. Omitted = oldest. */
  classId?: string | null;
}

export function createClassQuiz(
  teacher: { id: string },
  input: CreateClassQuizInput
): { id: string; bankShort: number; assigned: number } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  if (!getApprovedSchoolMembership(teacher.id)) return { error: NO_APPROVED_SCHOOL_ERROR, code: "no_school" };
  const cls = resolveTeacherClass(teacher.id, input.classId);
  if (!cls) return { error: input.classId ? "الفصل ده مش من فصولك" : "اعمل فصلك الأول" };
  const approved = approvedMembers(cls.id);
  if (!approved.length) return { error: "الفصل فاضي لسه. اقبل طلاب الأول وبعدين اعمل الكويز" };
  const wanted = [...new Set((input.memberIds || []).map(String))].filter(Boolean);
  const selected = wanted.length ? approved.filter((m) => wanted.includes(m.id)) : approved;
  if (!selected.length || (wanted.length && selected.length !== wanted.length)) {
    return { error: "اختيار الطلاب غير صحيح. الكويز بيروح لطلاب فصلك المعتمدين بس" };
  }
  if (selected.length > 60) return { error: "الحد الأقصى 60 طالب في كويز الفصل" };
  const childIds = selected.map((m) => m.child_id);
  const bankWant = Math.max(0, Math.round(Number(input.bankCount) || 0));
  if (bankWant > 0) {
    const libs = new Set(childIds.map((id) => libraryIdForChild(id) || id));
    if (libs.size > 1) {
      return {
        error:
          "الطلاب المختارين في صفوف مختلفة، فبنك الأسئلة مش هيشتغل. اختار طلاب صف واحد للبنك، أو اكتب الأسئلة بإيدك ودي بتشتغل دايماً",
      };
    }
  }
  const quizInput: CreateQuizInput = {
    title: input.title,
    subjectId: input.subjectId,
    unitIds: input.unitIds,
    bankCount: input.bankCount,
    custom: input.custom,
    dueDate: input.dueDate,
    timeLimitMin: input.timeLimitMin,
    childIds,
  };
  const result = createParentQuiz({ id: teacher.id, role: "teacher" }, quizInput, {
    classId: cls.id,
    allowedChildIds: childIds,
    subjectName: cls.subject,
  });
  if (!("error" in result)) logEvent("teacher", teacher.id, "class_quiz_created", cls.id, null);
  return result;
}

// ============================================================================ student + parent views

export function getStudentClassState(childId: string) {
  const rows = db()
    .prepare(
      `SELECT m.*, c.name AS class_name, c.subject AS class_subject, c.grade_level AS class_grade,
              c.teacher_id AS teacher_id, c.school_id AS school_id, sc.name AS school_name
       FROM class_members m JOIN classes c ON c.id = m.class_id
       LEFT JOIN schools sc ON sc.id = c.school_id
       WHERE m.child_id = ? AND m.status IN ('pending','approved')
       ORDER BY m.requested_at DESC`
    )
    .all(childId) as unknown as Array<
    MemberRow & { class_name: string; class_subject: string; class_grade: string; teacher_id: string; school_id: string | null; school_name: string | null }
  >;
  // Lazy materialization: opening «فصلي» also releases due scheduled quizzes.
  for (const m of rows) if (m.status === "approved") { materializeClassSchedules(m.class_id); ensureCompetitionAssignments(m.class_id); }
  return {
    memberships: rows.map((m) => {
      let honor: { top: HonorEntry[]; my_rank: number | null; my_points: number } | null = null;
      if (m.status === "approved") {
        const board = honorBoard(m.class_id);
        const mine = board.find((e) => e.child_id === childId);
        honor = {
          top: board.slice(0, 3).map(({ child_id: _c, ...rest }) => rest),
          my_rank: mine?.rank ?? null,
          my_points: mine?.class_points || 0,
        };
      }
      let schoolHonor: {
        school_name: string;
        top: SchoolHonorEntry[];
        my_rank: number | null;
        my_points: number;
      } | null = null;
      if (m.status === "approved" && m.school_id) {
        const board = schoolHonorBoard(m.school_id);
        const mine = board.find((e) => e.child_id === childId && e.class_id === m.class_id);
        schoolHonor = {
          school_name: m.school_name || "",
          top: board.slice(0, 3).map(({ child_id: _c, class_id: _cl, ...rest }) => rest),
          my_rank: mine?.rank ?? null,
          my_points: mine?.class_points || 0,
        };
      }
      return {
        class_id: m.class_id,
        class_name: m.class_name,
        school_name: m.school_name || null,
        school_honor: schoolHonor,
        subject: m.class_subject,
        grade_level: m.class_grade,
        teacher_name: teacherName(m.teacher_id),
        status: m.status,
        requested_at: m.requested_at,
        honor,
        competitions: m.status === "approved" ? studentCompetitions(m.class_id, childId) : [],
        certificates: m.status === "approved" ? certificatesForChildInClass(m.class_id, childId) : [],
      };
    }),
  };
}

export function getParentClassOverview(parentId: string) {
  const rows = db()
    .prepare(
      `SELECT m.*, c.name AS class_name, c.subject AS class_subject, c.teacher_id AS teacher_id,
              ch.name AS child_name, ch.avatar AS child_avatar, sc.name AS school_name
       FROM class_members m
       JOIN classes c ON c.id = m.class_id
       LEFT JOIN schools sc ON sc.id = c.school_id
       JOIN children ch ON ch.id = m.child_id
       WHERE ch.parent_id = ?
       ORDER BY m.requested_at DESC`
    )
    .all(parentId) as unknown as Array<
    MemberRow & {
      class_name: string;
      class_subject: string;
      teacher_id: string;
      child_name: string;
      child_avatar: string;
      school_name: string | null;
    }
  >;
  return {
    memberships: rows.map((m) => ({
      child_id: m.child_id,
      child_name: m.child_name,
      child_avatar: m.child_avatar,
      class_id: m.class_id,
      class_name: m.class_name,
      school_name: m.school_name || null,
      subject: m.class_subject,
      teacher_name: teacherName(m.teacher_id),
      status: m.status,
      parent_blocked: m.parent_blocked === 1,
      is_new_alert: m.status === "approved" && !m.parent_seen_at,
      requested_at: m.requested_at,
      decided_at: m.decided_at,
      certificates: certificatesForChildInClass(m.class_id, m.child_id),
    })),
  };
}

// ============================================================================ phase 2: schedules, competitions, certificates, reports
//
// Same privacy rules as phase 1: the teacher only ever sees first name +
// avatar + grade + class data. Everything here is behind the same feature
// flag (still OFF by default); scheduled quizzes materialize lazily when the
// teacher dashboard or a student's class page is opened — no cron.

export interface QuizTemplateInput {
  subjectId: string;
  unitIds: string[];
  bankCount: number;
  custom: CustomQuestionInput[];
  timeLimitMin?: number | null;
}

function validateTemplate(t: QuizTemplateInput): string | null {
  const bank = Math.max(0, Math.round(Number(t.bankCount) || 0));
  const custom = Array.isArray(t.custom) ? t.custom : [];
  if (bank > 50) return "الحد الأقصى 50 سؤال من البنك";
  if (bank > 0 && !cleanText(t.subjectId, 120)) return "اختر مادة بنك الأسئلة";
  if (bank + custom.length < 1) return "ضيف أسئلة من البنك أو اكتب سؤال بإيدك";
  if (bank + custom.length > 60) return "الحد الأقصى 60 سؤال";
  for (const c of custom.slice(0, 30)) {
    const options = (Array.isArray(c.options) ? c.options : []).map((o) => cleanText(o, 160)).filter(Boolean);
    if (cleanText(c.prompt, 300).length < 3) return "نص سؤال مكتوب ناقص";
    if (options.length < 2 || options.length > 6) return "كل سؤال محتاج من 2 إلى 6 اختيارات";
    const correct = Math.round(Number(c.correct));
    if (!Number.isInteger(correct) || correct < 0 || correct >= (Array.isArray(c.options) ? c.options.length : 0)) {
      return "حدد الإجابة الصحيحة لكل سؤال";
    }
    if (!cleanText(c.options[correct], 160)) return "الإجابة الصحيحة فاضية";
  }
  if (t.timeLimitMin !== null && t.timeLimitMin !== undefined && Number(t.timeLimitMin) > 0) {
    const m = Math.round(Number(t.timeLimitMin));
    if (m < 1 || m > 180) return "الوقت لازم يكون من 1 إلى 180 دقيقة";
  }
  return null;
}

function templateFields(t: QuizTemplateInput) {
  return {
    subject_id: cleanText(t.subjectId, 120),
    unit_ids_json: JSON.stringify([...new Set((t.unitIds || []).map(String))].slice(0, 80)),
    bank_count: Math.max(0, Math.round(Number(t.bankCount) || 0)),
    custom_json: JSON.stringify(
      (t.custom || []).slice(0, 30).map((c) => ({
        prompt: cleanText(c.prompt, 300),
        options: (Array.isArray(c.options) ? c.options : []).slice(0, 8).map((o) => cleanText(o, 160)),
        correct: Math.round(Number(c.correct)),
        explanation: cleanText(c.explanation, 400),
      }))
    ),
    time_limit_min:
      t.timeLimitMin === null || t.timeLimitMin === undefined || Number(t.timeLimitMin) <= 0
        ? null
        : Math.round(Number(t.timeLimitMin)),
  };
}

// ---------------------------------------------------------------- schedules

interface ScheduleRow {
  id: string;
  class_id: string;
  title: string;
  cadence: string;
  weekday: number | null;
  month_day: number | null;
  subject_id: string;
  unit_ids_json: string;
  bank_count: number;
  custom_json: string;
  time_limit_min: number | null;
  due_days: number;
  active: number;
  active_from_day: string;
  created_at: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}
function lastDayOfMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/**
 * The most recent occurrence of a schedule on or before `now` (Riyadh day),
 * with its period key. Weekly periods key on the occurrence date, monthly
 * periods on the month — one run per period, however often pages open.
 */
export function scheduleOccurrence(
  cadence: string,
  weekday: number | null,
  monthDay: number | null,
  now: Date = new Date()
): { occurrence_day: string; period_key: string } {
  const today = dayKey(now);
  if (cadence === "weekly") {
    const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
    const diff = (dow - (weekday ?? 0) + 7) % 7;
    const occ = addDays(today, -diff);
    return { occurrence_day: occ, period_key: `W:${occ}` };
  }
  const [y, m, d] = today.split("-").map(Number);
  const occThis = Math.min(monthDay ?? 1, lastDayOfMonth(y, m));
  if (d >= occThis) {
    const occ = `${today.slice(0, 8)}${String(occThis).padStart(2, "0")}`;
    return { occurrence_day: occ, period_key: `M:${today.slice(0, 7)}` };
  }
  const prev = new Date(Date.UTC(y, m - 2, 1));
  const py = prev.getUTCFullYear();
  const pm = prev.getUTCMonth() + 1;
  const occDay = Math.min(monthDay ?? 1, lastDayOfMonth(py, pm));
  const occ = `${py}-${String(pm).padStart(2, "0")}-${String(occDay).padStart(2, "0")}`;
  return { occurrence_day: occ, period_key: `M:${occ.slice(0, 7)}` };
}

function nextOccurrenceDay(row: ScheduleRow, now: Date): string {
  const { occurrence_day } = scheduleOccurrence(row.cadence, row.weekday, row.month_day, now);
  const today = dayKey(now);
  if (occurrence_day >= today && occurrence_day >= row.active_from_day) return occurrence_day;
  if (row.cadence === "weekly") return addDays(occurrence_day, 7);
  const [y, m] = occurrence_day.split("-").map(Number);
  const next = new Date(Date.UTC(y, m, 1));
  const ny = next.getUTCFullYear();
  const nm = next.getUTCMonth() + 1;
  const day = Math.min(row.month_day ?? 1, lastDayOfMonth(ny, nm));
  return `${ny}-${String(nm).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export interface CreateScheduleInput extends QuizTemplateInput {
  classId?: string | null;
  title: string;
  cadence: "weekly" | "monthly";
  weekday?: number | null;
  monthDay?: number | null;
  dueDays?: number;
}

export function createQuizSchedule(
  teacherId: string,
  input: CreateScheduleInput
): { id: string } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  if (!getApprovedSchoolMembership(teacherId)) return { error: NO_APPROVED_SCHOOL_ERROR, code: "no_school" };
  const cls = resolveTeacherClass(teacherId, input.classId);
  if (!cls) return { error: input.classId ? "الفصل ده مش من فصولك" : "اعمل فصلك الأول" };
  const title = cleanText(input.title, 120);
  if (!title) return { error: "اكتب عنوان الاختبار المجدول" };
  if (input.cadence !== "weekly" && input.cadence !== "monthly") return { error: "اختر التكرار: أسبوعي أو شهري" };
  const weekday = input.cadence === "weekly" ? Math.round(Number(input.weekday)) : null;
  const monthDay = input.cadence === "monthly" ? Math.round(Number(input.monthDay)) : null;
  if (weekday !== null && (!Number.isInteger(weekday) || weekday < 0 || weekday > 6)) return { error: "اختر يوم الأسبوع" };
  if (monthDay !== null && (!Number.isInteger(monthDay) || monthDay < 1 || monthDay > 31)) return { error: "اختر يوم من الشهر (1 إلى 31)" };
  const dueDays = Math.round(Number(input.dueDays ?? 3));
  if (!Number.isInteger(dueDays) || dueDays < 0 || dueDays > 30) return { error: "مهلة التسليم لازم تكون من 0 إلى 30 يوم" };
  const tplError = validateTemplate(input);
  if (tplError) return { error: tplError };
  const f = templateFields(input);
  const id = `sch-${crypto.randomUUID().slice(0, 12)}`;
  db()
    .prepare(
      `INSERT INTO class_quiz_schedules
       (id, class_id, title, cadence, weekday, month_day, subject_id, unit_ids_json, bank_count, custom_json, time_limit_min, due_days, active, active_from_day, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(id, cls.id, title, input.cadence, weekday, monthDay, f.subject_id, f.unit_ids_json, f.bank_count, f.custom_json, f.time_limit_min, dueDays, dayKey(), nowIso());
  logEvent("teacher", teacherId, "schedule_created", cls.id, null);
  // If today is already an occurrence day, the first quiz goes out now.
  materializeClassSchedules(cls.id);
  return { id };
}

export function listQuizSchedules(teacherId: string, now: Date = new Date(), classId?: string | null) {
  const cls = resolveTeacherClass(teacherId, classId);
  if (!cls) return [];
  const rows = db()
    .prepare("SELECT * FROM class_quiz_schedules WHERE class_id = ? ORDER BY created_at DESC")
    .all(cls.id) as unknown as ScheduleRow[];
  return rows.map((r) => {
    const lastRun = db()
      .prepare("SELECT period_key, occurrence_day, status, quiz_id, created_at FROM class_schedule_runs WHERE schedule_id = ? ORDER BY created_at DESC LIMIT 1")
      .get(r.id) as { period_key: string; occurrence_day: string; status: string; quiz_id: string | null; created_at: string } | undefined;
    const runs = db()
      .prepare("SELECT COUNT(*) AS n FROM class_schedule_runs WHERE schedule_id = ? AND status = 'created'")
      .get(r.id) as { n: number };
    return {
      id: r.id,
      title: r.title,
      cadence: r.cadence,
      weekday: r.weekday,
      month_day: r.month_day,
      bank_count: r.bank_count,
      custom_count: (JSON.parse(r.custom_json || "[]") as unknown[]).length,
      time_limit_min: r.time_limit_min,
      due_days: r.due_days,
      active: r.active === 1,
      next_occurrence_day: r.active === 1 ? nextOccurrenceDay(r, now) : null,
      quizzes_created: runs.n,
      last_run: lastRun
        ? { occurrence_day: lastRun.occurrence_day, status: lastRun.status, quiz_id: lastRun.quiz_id }
        : null,
      created_at: r.created_at,
    };
  });
}

/** action: "pause" | "resume" | "delete" — own active class's schedules only. */
export function updateQuizSchedule(
  teacherId: string,
  scheduleId: string,
  action: "pause" | "resume" | "delete"
): { ok: true } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const membership = getApprovedSchoolMembership(teacherId);
  if (!membership) return { error: NO_APPROVED_SCHOOL_ERROR, code: "no_school" };
  const row = db()
    .prepare(
      `SELECT s.* FROM class_quiz_schedules s JOIN classes c ON c.id = s.class_id
       WHERE s.id = ? AND c.teacher_id = ? AND c.school_id = ? AND c.archived_at IS NULL`
    )
    .get(scheduleId, teacherId, membership.school_id) as unknown as ScheduleRow | undefined;
  if (!row) return { error: "الجدول ده مش موجود في فصولك" };
  const cls = classById(row.class_id)!;
  if (action === "delete") {
    db().prepare("DELETE FROM class_schedule_runs WHERE schedule_id = ?").run(row.id);
    db().prepare("DELETE FROM class_quiz_schedules WHERE id = ?").run(row.id);
    logEvent("teacher", teacherId, "schedule_deleted", cls.id, null);
  } else if (action === "pause") {
    db().prepare("UPDATE class_quiz_schedules SET active = 0 WHERE id = ?").run(row.id);
    logEvent("teacher", teacherId, "schedule_paused", cls.id, null);
  } else {
    // Resume from today: periods that passed while paused are not backfilled.
    db().prepare("UPDATE class_quiz_schedules SET active = 1, active_from_day = ? WHERE id = ?").run(dayKey(), row.id);
    logEvent("teacher", teacherId, "schedule_resumed", cls.id, null);
    materializeClassSchedules(cls.id);
  }
  return { ok: true };
}

/**
 * Lazy materialization: for every active schedule whose current period is
 * due and has no run yet, create the quiz for the students approved right
 * now. An empty class skips the period (recorded, never retried); a template
 * failure (e.g. mixed grades with a bank) records nothing, so fixing the
 * class and reopening the page retries the same period. Idempotent: the
 * UNIQUE(schedule_id, period_key) run row is the guard.
 */
export function materializeClassSchedules(
  classId: string,
  now: Date = new Date()
): Array<{ schedule_id: string; period_key: string; status: "created" | "skipped_empty" | "failed"; quiz_id?: string; error?: string }> {
  const out: Array<{ schedule_id: string; period_key: string; status: "created" | "skipped_empty" | "failed"; quiz_id?: string; error?: string }> = [];
  if (!teacherClassesEnabled()) return out;
  const cls = classById(classId);
  if (!cls || cls.archived_at) return out;
  if (!cls.school_id || !approvedSchoolMembershipFor(cls.school_id, cls.teacher_id)) return out;
  const rows = db()
    .prepare("SELECT * FROM class_quiz_schedules WHERE class_id = ? AND active = 1")
    .all(classId) as unknown as ScheduleRow[];
  for (const r of rows) {
    const { occurrence_day, period_key } = scheduleOccurrence(r.cadence, r.weekday, r.month_day, now);
    if (occurrence_day < r.active_from_day) continue;
    const existing = db()
      .prepare("SELECT 1 AS x FROM class_schedule_runs WHERE schedule_id = ? AND period_key = ?")
      .get(r.id, period_key);
    if (existing) continue;
    const insertRun = (status: string, quizId: string | null) =>
      db()
        .prepare(
          "INSERT INTO class_schedule_runs (id, schedule_id, class_id, period_key, occurrence_day, status, quiz_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(`run-${crypto.randomUUID().slice(0, 12)}`, r.id, classId, period_key, occurrence_day, status, quizId, nowIso());
    if (!approvedMembers(classId).length) {
      insertRun("skipped_empty", null);
      logEvent("system", "", "schedule_skipped_empty", classId, null);
      out.push({ schedule_id: r.id, period_key, status: "skipped_empty" });
      continue;
    }
    const today = dayKey(now);
    const due = addDays(occurrence_day, r.due_days);
    const result = createClassQuiz(
      { id: cls.teacher_id },
      {
        classId: cls.id,
        title: `${r.title} — ${occurrence_day}`,
        subjectId: r.subject_id,
        unitIds: JSON.parse(r.unit_ids_json || "[]") as string[],
        bankCount: r.bank_count,
        custom: JSON.parse(r.custom_json || "[]") as CustomQuestionInput[],
        dueDate: due < today ? today : due,
        timeLimitMin: r.time_limit_min,
      }
    );
    if ("error" in result) {
      out.push({ schedule_id: r.id, period_key, status: "failed", error: result.error });
      continue;
    }
    insertRun("created", result.id);
    logEvent("system", "", "schedule_quiz_created", classId, null);
    out.push({ schedule_id: r.id, period_key, status: "created", quiz_id: result.id });
  }
  return out;
}

// ---------------------------------------------------------------- competitions

interface CompetitionRow {
  id: string;
  class_id: string;
  quiz_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  created_at: string;
}

export type CompetitionStatus = "upcoming" | "running" | "ended";
export function competitionStatus(c: { starts_at: string; ends_at: string }, now: Date = new Date()): CompetitionStatus {
  const t = now.getTime();
  if (t < Date.parse(c.starts_at)) return "upcoming";
  if (t > Date.parse(c.ends_at)) return "ended";
  return "running";
}

interface CompetitionEntry {
  child_id: string;
  first_name: string;
  avatar: string;
  grade_level: string;
  done: boolean;
  best_score: number | null;
  total: number | null;
  best_pct: number | null;
  finished_at: string | null;
}

/** Best score per approved student on the competition quiz, ranked. */
function competitionLeaderboard(comp: CompetitionRow): Array<CompetitionEntry & { rank: number | null }> {
  const rows = db()
    .prepare(
      `SELECT a.child_id AS child_id, a.status AS status, a.score AS score, a.total AS total, a.finished_at AS finished_at,
              (SELECT MAX(att.score) FROM parent_quiz_attempts att WHERE att.assignment_id = a.id) AS best
       FROM parent_quiz_assignments a WHERE a.quiz_id = ?`
    )
    .all(comp.quiz_id) as unknown as Array<{
    child_id: string; status: string; score: number; total: number; finished_at: string | null; best: number | null;
  }>;
  const byChild = new Map(rows.map((r) => [r.child_id, r]));
  const entries: CompetitionEntry[] = approvedMembers(comp.class_id).map((m) => {
    const child = getChildById(m.child_id);
    const a = byChild.get(m.child_id);
    const done = a?.status === "done";
    const best = done ? Math.max(Number(a.score || 0), Number(a.best || 0)) : null;
    const total = a ? Number(a.total) : null;
    return {
      child_id: m.child_id,
      first_name: firstNameOf(child?.name || ""),
      avatar: child?.avatar || "🙂",
      grade_level: child?.grade_level || "",
      done,
      best_score: best,
      total,
      best_pct: done && total ? Math.round(((best ?? 0) / total) * 100) : null,
      finished_at: done ? a.finished_at : null,
    };
  });
  entries.sort(
    (a, b) =>
      Number(b.done) - Number(a.done) ||
      (b.best_pct ?? -1) - (a.best_pct ?? -1) ||
      (b.best_score ?? -1) - (a.best_score ?? -1) ||
      String(a.finished_at || "9999").localeCompare(String(b.finished_at || "9999")) ||
      a.first_name.localeCompare(b.first_name, "ar")
  );
  let rank = 0;
  return entries.map((e) => ({ ...e, rank: e.done ? ++rank : null }));
}

export interface CreateCompetitionInput extends QuizTemplateInput {
  classId?: string | null;
  title: string;
  startsAt: string;
  endsAt: string;
}

export function createCompetition(
  teacher: { id: string },
  input: CreateCompetitionInput
): { id: string; quiz_id: string } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  if (!getApprovedSchoolMembership(teacher.id)) return { error: NO_APPROVED_SCHOOL_ERROR, code: "no_school" };
  const cls = resolveTeacherClass(teacher.id, input.classId);
  if (!cls) return { error: input.classId ? "الفصل ده مش من فصولك" : "اعمل فصلك الأول" };
  const title = cleanText(input.title, 120);
  if (!title) return { error: "اكتب عنوان المسابقة" };
  const starts = Date.parse(input.startsAt);
  const ends = Date.parse(input.endsAt);
  if (Number.isNaN(starts) || Number.isNaN(ends)) return { error: "مواعيد المسابقة غير صحيحة" };
  if (ends <= starts) return { error: "نهاية المسابقة لازم تكون بعد بدايتها" };
  if (ends <= Date.now()) return { error: "المسابقة دي انتهت قبل ما تبدأ. اختر نهاية في المستقبل" };
  const tplError = validateTemplate(input);
  if (tplError) return { error: tplError };
  // The quiz itself is a normal class quiz (auto-graded); parent-quizzes
  // hides it from students outside the competition window.
  const quiz = createClassQuiz(teacher, {
    classId: cls.id,
    title,
    subjectId: input.subjectId,
    unitIds: input.unitIds,
    bankCount: input.bankCount,
    custom: input.custom,
    dueDate: dayKey(new Date(ends)),
    timeLimitMin: input.timeLimitMin,
  });
  if ("error" in quiz) return quiz;
  const id = `comp-${crypto.randomUUID().slice(0, 12)}`;
  db()
    .prepare("INSERT INTO class_competitions (id, class_id, quiz_id, title, starts_at, ends_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, cls.id, quiz.id, title, new Date(starts).toISOString(), new Date(ends).toISOString(), nowIso());
  logEvent("teacher", teacher.id, "competition_created", cls.id, null);
  return { id, quiz_id: quiz.id };
}

function competitionsOfClass(classId: string): CompetitionRow[] {
  return db()
    .prepare("SELECT * FROM class_competitions WHERE class_id = ? ORDER BY starts_at DESC")
    .all(classId) as unknown as CompetitionRow[];
}

/**
 * Students approved after a competition was created still get its quiz while
 * the competition is upcoming/running (lazy, on dashboard/student page open).
 * Ended competitions never gain new assignments.
 */
export function ensureCompetitionAssignments(classId: string, now: Date = new Date()) {
  if (!teacherClassesEnabled()) return;
  const cls = classById(classId);
  if (!cls || cls.archived_at) return;
  if (!cls.school_id || !approvedSchoolMembershipFor(cls.school_id, cls.teacher_id)) return;
  const approved = approvedMembers(classId);
  if (!approved.length) return;
  for (const comp of competitionsOfClass(classId)) {
    if (competitionStatus(comp, now) === "ended") continue;
    const totalRow = db()
      .prepare("SELECT total FROM parent_quiz_assignments WHERE quiz_id = ? LIMIT 1")
      .get(comp.quiz_id) as { total: number } | undefined;
    const total =
      totalRow?.total ??
      (db().prepare("SELECT COUNT(*) AS n FROM parent_quiz_questions WHERE quiz_id = ?").get(comp.quiz_id) as { n: number }).n;
    const existing = new Set(
      (db().prepare("SELECT child_id FROM parent_quiz_assignments WHERE quiz_id = ?").all(comp.quiz_id) as Array<{ child_id: string }>).map(
        (r) => r.child_id
      )
    );
    for (const m of approved) {
      if (existing.has(m.child_id)) continue;
      db()
        .prepare("INSERT INTO parent_quiz_assignments (id, quiz_id, child_id, status, assigned_at, total) VALUES (?, ?, ?, 'pending', ?, ?)")
        .run(`pqa-${crypto.randomUUID().slice(0, 12)}`, comp.quiz_id, m.child_id, nowIso(), total);
    }
  }
}

/** Teacher view: full leaderboard, first names only. Other teachers see none. */
export function listTeacherCompetitions(teacherId: string, now: Date = new Date(), classId?: string | null) {
  const cls = resolveTeacherClass(teacherId, classId);
  if (!cls) return [];
  return competitionsOfClass(cls.id).map((c) => ({
    id: c.id,
    quiz_id: c.quiz_id,
    title: c.title,
    starts_at: c.starts_at,
    ends_at: c.ends_at,
    status: competitionStatus(c, now),
    leaderboard: competitionLeaderboard(c).map(({ child_id: _c, ...rest }) => rest),
  }));
}

/** Student view: top 3 + own rank/best + status. */
function studentCompetitions(classId: string, childId: string, now: Date = new Date()) {
  return competitionsOfClass(classId).map((c) => {
    const board = competitionLeaderboard(c);
    const mine = board.find((e) => e.child_id === childId);
    return {
      id: c.id,
      title: c.title,
      starts_at: c.starts_at,
      ends_at: c.ends_at,
      status: competitionStatus(c, now),
      top: board
        .filter((e) => e.done)
        .slice(0, 3)
        .map((e) => ({
          rank: e.rank,
          first_name: e.first_name,
          avatar: e.avatar,
          best_score: e.best_score,
          total: e.total,
          best_pct: e.best_pct,
        })),
      my_rank: mine?.rank ?? null,
      my_best_pct: mine?.best_pct ?? null,
      my_done: mine?.done ?? false,
    };
  });
}

// ---------------------------------------------------------------- certificates

interface CertificateRow {
  id: string;
  class_id: string;
  child_id: string;
  title: string;
  reason: string;
  created_at: string;
}

export function issueCertificate(
  teacherId: string,
  input: { memberId: string; title: string; reason: string; classId?: string | null }
): { id: string } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const membership = getApprovedSchoolMembership(teacherId);
  if (!membership) return { error: NO_APPROVED_SCHOOL_ERROR, code: "no_school" };
  const title = cleanText(input.title, 120);
  const reason = cleanText(input.reason, 300);
  if (!title) return { error: "اكتب عنوان الشهادة" };
  if (!reason) return { error: "اكتب سبب الشهادة" };
  const member = db()
    .prepare(
      `SELECT m.* FROM class_members m JOIN classes c ON c.id = m.class_id
       WHERE m.id = ? AND c.teacher_id = ? AND c.school_id = ? AND c.archived_at IS NULL ${input.classId ? "AND m.class_id = ?" : ""}`
    )
    .get(
      ...(input.classId
        ? [String(input.memberId || ""), teacherId, membership.school_id, input.classId]
        : [String(input.memberId || ""), teacherId, membership.school_id])
    ) as unknown as MemberRow | undefined;
  if (!member) return { error: "الطالب ده مش موجود في فصولك" };
  const cls = classById(member.class_id)!;
  if (member.status !== "approved") return { error: "الشهادة بتطلع لطالب معتمد في الفصل بس" };
  const id = `cert-${crypto.randomUUID().slice(0, 12)}`;
  db()
    .prepare("INSERT INTO class_certificates (id, class_id, child_id, title, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, cls.id, member.child_id, title, reason, nowIso());
  logEvent("teacher", teacherId, "certificate_issued", cls.id, member.child_id);
  return { id };
}

export function listTeacherCertificates(teacherId: string, classId?: string | null) {
  const cls = resolveTeacherClass(teacherId, classId);
  if (!cls) return [];
  const rows = db()
    .prepare("SELECT * FROM class_certificates WHERE class_id = ? ORDER BY created_at DESC")
    .all(cls.id) as unknown as CertificateRow[];
  return rows.map((r) => {
    const child = getChildById(r.child_id);
    return {
      id: r.id,
      first_name: firstNameOf(child?.name || ""),
      avatar: child?.avatar || "🙂",
      title: r.title,
      reason: r.reason,
      issued_at: r.created_at,
    };
  });
}

function certificatesForChildInClass(classId: string, childId: string) {
  const cls = classById(classId);
  const rows = db()
    .prepare("SELECT * FROM class_certificates WHERE class_id = ? AND child_id = ? ORDER BY created_at DESC")
    .all(classId, childId) as unknown as CertificateRow[];
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    reason: r.reason,
    class_name: cls?.name || "",
    subject: cls?.subject || "",
    teacher_name: cls ? teacherName(cls.teacher_id) : "",
    issued_at: r.created_at,
  }));
}

// ---------------------------------------------------------------- reports + CSV

/** Last-7-days class summary for the teacher dashboard. Class data only. */
export function getTeacherWeeklyReport(teacherId: string, now: Date = new Date(), classId?: string | null) {
  const cls = resolveTeacherClass(teacherId, classId);
  const empty = {
    week_quizzes: 0,
    submissions: 0,
    average_pct: null as number | null,
    most_active_first_name: null as string | null,
    most_active_submissions: 0,
  };
  if (!cls) return empty;
  const from = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  const to = now.toISOString();
  const quizCount = db()
    .prepare(
      `SELECT COUNT(*) AS n FROM class_quizzes cq JOIN parent_quizzes q ON q.id = cq.quiz_id
       WHERE cq.class_id = ? AND q.created_at >= ? AND q.created_at <= ?`
    )
    .get(cls.id, from, to) as { n: number };
  const rows = db()
    .prepare(
      `SELECT a.child_id AS child_id, a.score AS score, a.total AS total,
              (SELECT MAX(att.score) FROM parent_quiz_attempts att WHERE att.assignment_id = a.id) AS best
       FROM parent_quiz_assignments a JOIN class_quizzes cq ON cq.quiz_id = a.quiz_id
       WHERE cq.class_id = ? AND a.status = 'done' AND a.finished_at >= ? AND a.finished_at <= ?`
    )
    .all(cls.id, from, to) as unknown as Array<{ child_id: string; score: number; total: number; best: number | null }>;
  const approvedIds = new Set(approvedMembers(cls.id).map((m) => m.child_id));
  const mine = rows.filter((r) => approvedIds.has(r.child_id));
  const pctSum = mine.reduce((s, r) => {
    const best = Math.max(Number(r.score || 0), Number(r.best || 0));
    return s + (Number(r.total) > 0 ? (best / Number(r.total)) * 100 : 0);
  }, 0);
  const perChild = new Map<string, number>();
  for (const r of mine) perChild.set(r.child_id, (perChild.get(r.child_id) || 0) + 1);
  let mostActive: string | null = null;
  let mostCount = 0;
  for (const [childId, n] of perChild) {
    if (n > mostCount) {
      mostCount = n;
      mostActive = firstNameOf(getChildById(childId)?.name || "");
    }
  }
  return {
    week_quizzes: quizCount.n,
    submissions: mine.length,
    average_pct: mine.length ? Math.round(pctSum / mine.length) : null,
    most_active_first_name: mostActive,
    most_active_submissions: mostCount,
  };
}

function csvCell(v: string | number | null): string {
  let s = v === null ? "" : String(v);
  // Neutralize spreadsheet formula injection from names/titles.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Class results CSV (UTF-8 BOM + CRLF so Arabic opens correctly in Excel).
 * First names only — same privacy rule as every teacher view.
 */
export function buildClassResultsCsv(teacherId: string, classId?: string | null): string | null {
  const cls = resolveTeacherClass(teacherId, classId);
  if (!cls) return null;
  const stats = classStatsByChild(cls.id);
  const header = ["الاسم الأول", "الصف", "كويزات منجزة", "متوسط الدرجات %", "نقاط الفصل", "آخر نشاط في الفصل"];
  const lines = [header.map(csvCell).join(",")];
  for (const m of approvedMembers(cls.id)) {
    const child = getChildById(m.child_id);
    const s = stats.get(m.child_id);
    lines.push(
      [
        csvCell(firstNameOf(child?.name || "")),
        csvCell(child?.grade_level || ""),
        csvCell(s?.done || 0),
        csvCell(s?.average_pct ?? ""),
        csvCell(s?.points || 0),
        csvCell(s?.last_activity_at ? s.last_activity_at.slice(0, 10) : ""),
      ].join(",")
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

// ============================================================================ phase 3: schools & manager-approved membership
//
// Rules:
// - One school per teacher: at most one 'pending' or 'approved' row per
//   teacher_id, enforced in routes/functions AND by SQLite partial unique
//   index `idx_school_teachers_one_active`.
// - Manager-approved joining: the school join code only locates the school
//   and submits a 'pending' request; only the school's coordinator (manager)
//   approves or rejects it.
// - No work before approval: every teacher work feature requires an active
//   'approved' membership in a school.
// - Immediate revocation & safe archiving: leaving or removal immediately
//   ends school + class access and archives the teacher's classes in that
//   school (code deactivated, schedules paused, records preserved, zero
//   deletion of teacher accounts or student home data).
// - Scoped aggregate-only manager view: manager sees pending join requests
//   (teacher name, status, date) and members list (teacher name, role,
//   aggregate class/student counts) + school honor/comparisons for THEIR
//   school only — never student home/family data or another school's data.

export type SchoolMembershipStatus = "pending" | "approved" | "rejected" | "withdrawn" | "removed" | "left";
export type SchoolTeacherStateStatus = "none" | SchoolMembershipStatus;

interface SchoolRow {
  id: string;
  name: string;
  coordinator_id: string;
  join_code: string;
  code_active: number;
  created_at: string;
}
export interface SchoolMembership {
  id: string;
  school_id: string;
  teacher_id: string;
  role: "coordinator" | "teacher";
  status: SchoolMembershipStatus;
  joined_at: string;
  requested_at: string | null;
  decided_at: string | null;
  decided_by: string | null;
  ended_at: string | null;
}

export interface TeacherSchoolState {
  status: SchoolTeacherStateStatus;
  school_id: string | null;
  school_name: string | null;
  role: "coordinator" | "teacher" | null;
  request_id: string | null;
  requested_at: string | null;
  decided_at: string | null;
  ended_at: string | null;
  can_request: boolean;
}

function schoolById(schoolId: string): SchoolRow | null {
  return (
    (db().prepare("SELECT * FROM schools WHERE id = ?").get(schoolId) as unknown as SchoolRow | undefined) || null
  );
}

export function getApprovedSchoolMembership(teacherId: string): SchoolMembership | null {
  return (
    (db()
      .prepare("SELECT * FROM school_teachers WHERE teacher_id = ? AND status = 'approved' LIMIT 1")
      .get(teacherId) as unknown as SchoolMembership | undefined) || null
  );
}

function activeOrPendingSchoolMembership(teacherId: string): SchoolMembership | null {
  return (
    (db()
      .prepare("SELECT * FROM school_teachers WHERE teacher_id = ? AND status IN ('approved','pending') LIMIT 1")
      .get(teacherId) as unknown as SchoolMembership | undefined) || null
  );
}

function approvedSchoolMembershipFor(schoolId: string, teacherId: string): SchoolMembership | null {
  return (
    (db()
      .prepare("SELECT * FROM school_teachers WHERE school_id = ? AND teacher_id = ? AND status = 'approved'")
      .get(schoolId, teacherId) as unknown as SchoolMembership | undefined) || null
  );
}

export function getTeacherSchoolState(teacherId: string): TeacherSchoolState {
  const active = activeOrPendingSchoolMembership(teacherId);
  if (active) {
    const school = schoolById(active.school_id);
    return {
      status: active.status,
      school_id: active.school_id,
      school_name: school?.name || null,
      role: active.status === "approved" ? active.role : null,
      request_id: active.id,
      requested_at: active.requested_at || active.joined_at,
      decided_at: active.decided_at,
      ended_at: active.ended_at,
      can_request: false,
    };
  }
  const latest = db()
    .prepare(
      `SELECT * FROM school_teachers
       WHERE teacher_id = ?
       ORDER BY COALESCE(ended_at, decided_at, requested_at, joined_at) DESC, school_id ASC
       LIMIT 1`
    )
    .get(teacherId) as unknown as SchoolMembership | undefined;
  if (latest) {
    const school = schoolById(latest.school_id);
    return {
      status: latest.status,
      school_id: latest.school_id,
      school_name: school?.name || null,
      role: null,
      request_id: latest.id,
      requested_at: latest.requested_at || latest.joined_at,
      decided_at: latest.decided_at,
      ended_at: latest.ended_at,
      can_request: true,
    };
  }
  return {
    status: "none",
    school_id: null,
    school_name: null,
    role: null,
    request_id: null,
    requested_at: null,
    decided_at: null,
    ended_at: null,
    can_request: true,
  };
}

export interface PublicSchool {
  id: string;
  name: string;
  role: "coordinator" | "teacher";
  /** Only the coordinator ever sees the school join code. */
  join_code: string | null;
  code_active: boolean | null;
  teachers_count: number;
  classes_count: number;
  created_at: string;
}
function publicSchool(school: SchoolRow, role: string): PublicSchool {
  const teachers = db()
    .prepare("SELECT COUNT(*) AS n FROM school_teachers WHERE school_id = ? AND status = 'approved'")
    .get(school.id) as { n: number };
  const classes = db()
    .prepare("SELECT COUNT(*) AS n FROM classes WHERE school_id = ? AND archived_at IS NULL")
    .get(school.id) as { n: number };
  const isCoordinator = role === "coordinator";
  return {
    id: school.id,
    name: school.name,
    role: isCoordinator ? "coordinator" : "teacher",
    join_code: isCoordinator ? school.join_code : null,
    code_active: isCoordinator ? school.code_active === 1 : null,
    teachers_count: teachers.n,
    classes_count: classes.n,
    created_at: school.created_at,
  };
}

export function listTeacherSchools(teacherId: string): PublicSchool[] {
  const rows = db()
    .prepare(
      `SELECT s.*, st.role AS my_role FROM schools s
       JOIN school_teachers st ON st.school_id = s.id
       WHERE st.teacher_id = ? AND st.status = 'approved'
       ORDER BY s.created_at ASC`
    )
    .all(teacherId) as unknown as Array<SchoolRow & { my_role: string }>;
  return rows.map((r) => publicSchool(r, r.my_role));
}

export interface AdminSchoolSummary {
  id: string;
  name: string;
  coordinator_id: string;
  coordinator_name: string;
  join_code: string;
  code_active: boolean;
  members_count: number;
  pending_requests_count: number;
  classes_count: number;
  created_at: string;
}

export interface EligibleCoordinatorOption {
  id: string;
  name: string;
  email: string;
}

function adminSchoolSummary(school: SchoolRow): AdminSchoolSummary {
  const coord = db().prepare("SELECT name FROM parents WHERE id = ?").get(school.coordinator_id) as
    | { name: string }
    | undefined;
  const members = db()
    .prepare("SELECT COUNT(*) AS n FROM school_teachers WHERE school_id = ? AND status = 'approved'")
    .get(school.id) as { n: number };
  const pending = db()
    .prepare("SELECT COUNT(*) AS n FROM school_teachers WHERE school_id = ? AND status = 'pending'")
    .get(school.id) as { n: number };
  const classes = db()
    .prepare("SELECT COUNT(*) AS n FROM classes WHERE school_id = ? AND archived_at IS NULL")
    .get(school.id) as { n: number };
  return {
    id: school.id,
    name: school.name,
    coordinator_id: school.coordinator_id,
    coordinator_name: coord?.name || "منسق غير محدد",
    join_code: school.join_code,
    code_active: school.code_active === 1,
    members_count: members.n,
    pending_requests_count: pending.n,
    classes_count: classes.n,
    created_at: school.created_at,
  };
}

/** Platform owner only: list all schools with coordinator, member, and pending request counts. */
export function listSchoolsForAdmin(): AdminSchoolSummary[] {
  const rows = db()
    .prepare("SELECT * FROM schools ORDER BY created_at DESC, id ASC")
    .all() as unknown as SchoolRow[];
  return rows.map((r) => adminSchoolSummary(r));
}

/**
 * Platform owner only: list Abu-Hazem-approved active teachers who have NO
 * active ('approved') or pending ('pending') school membership, eligible to
 * be appointed as coordinator of a new school.
 */
export function listEligibleCoordinatorsForAdmin(): EligibleCoordinatorOption[] {
  return db()
    .prepare(
      `SELECT p.id, p.name, p.email
       FROM parents p
       WHERE p.role = 'teacher'
         AND p.status = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM school_teachers st
           WHERE st.teacher_id = p.id
             AND st.status IN ('approved', 'pending')
         )
       ORDER BY p.name ASC, p.created_at ASC`
    )
    .all() as unknown as EligibleCoordinatorOption[];
}

/**
 * Platform owner only: create a school and appoint an Abu-Hazem-approved
 * teacher (with no active/pending school membership) as its coordinator.
 * Enforces owner role in SQLite AND the one-school-per-teacher rule (409).
 */
export function createSchool(
  owner: { id: string },
  input: { name: string; coordinatorId: string }
): { school: AdminSchoolSummary } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const ownerRow = db()
    .prepare("SELECT id, role, status FROM parents WHERE id = ?")
    .get(cleanText(owner?.id, 80)) as { id: string; role: string; status: string } | undefined;
  if (!ownerRow || ownerRow.role !== "owner" || ownerRow.status !== "active") {
    return { error: "إنشاء المدارس وتعيين منسقيها متاح لإدارة المنصة فقط", code: "forbidden" };
  }
  const name = cleanText(input.name, 100);
  if (!name) return { error: "اكتب اسم المدرسة" };
  const coordinatorId = cleanText(input.coordinatorId, 80);
  if (!coordinatorId) return { error: "اختر منسق المدرسة من المدرسين المعتمدين" };
  const coord = db()
    .prepare("SELECT id, role, status FROM parents WHERE id = ?")
    .get(coordinatorId) as { id: string; role: string; status: string } | undefined;
  if (!coord || coord.role !== "teacher" || coord.status !== "active") {
    return { error: "المنسق المختار لازم يكون حساب مدرس معتمد ونشط في المنصة", code: "invalid" };
  }
  const existing = activeOrPendingSchoolMembership(coordinatorId);
  if (existing) {
    return {
      error:
        existing.status === "approved"
          ? "المدرس ده عضو بالفعل في مدرسة تانية. كل مدرس ليه مدرسة واحدة بس"
          : "المدرس ده عنده طلب انضمام قيد المراجعة بالفعل. ما ينفعش تعيينه منسق لمدرسة تانية",
      code: "conflict",
    };
  }
  const id = `schl-${crypto.randomUUID().slice(0, 12)}`;
  const membershipId = `sm-${crypto.randomUUID().slice(0, 12)}`;
  const now = nowIso();
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    d.prepare(
      "INSERT INTO schools (id, name, coordinator_id, join_code, code_active, created_at) VALUES (?, ?, ?, ?, 1, ?)"
    ).run(id, name, coordinatorId, generateJoinCode(), now);
    d.prepare(
      `INSERT INTO school_teachers (id, school_id, teacher_id, role, status, joined_at, requested_at, decided_at, decided_by, ended_at)
       VALUES (?, ?, ?, 'coordinator', 'approved', ?, ?, ?, ?, NULL)`
    ).run(membershipId, id, coordinatorId, now, now, now, ownerRow.id);
    d.exec("COMMIT");
  } catch (err) {
    try { d.exec("ROLLBACK"); } catch { /* ignore */ }
    if (err instanceof Error && /UNIQUE/i.test(err.message)) {
      return { error: "المدرس ده مرتبط بالفعل بمدرسة أو طلب قيد المراجعة", code: "conflict" };
    }
    throw err;
  }
  logEvent("owner", ownerRow.id, "school_created", "", null);
  return { school: adminSchoolSummary(schoolById(id)!) };
}

const GENERIC_SCHOOL_CODE_ERROR = "كود المدرسة ده مش صحيح أو مش شغال. اتأكد منه وحاول تاني";

function resolveSchoolByJoinCode(
  teacherId: string,
  rawCode: unknown
): { school: SchoolRow } | { error: string; code: "invalid" | "locked" } {
  const fails = joinFailures();
  const failKey = `school:${teacherId}`;
  const entry = fails.get(failKey);
  if (entry && entry.lockedUntil > Date.now()) {
    return { error: "محاولات كتير غلط. استنى شوية وحاول تاني", code: "locked" };
  }
  const code = normalizeJoinCode(rawCode);
  const school =
    code.length === 6
      ? (db()
          .prepare("SELECT * FROM schools WHERE join_code = ? AND code_active = 1")
          .get(code) as unknown as SchoolRow | undefined)
      : undefined;
  if (!school) {
    // Unknown AND cancelled codes get one generic message; count failures.
    const now = Date.now();
    const e = !entry || now - entry.firstAt > 15 * 60_000 ? { count: 0, firstAt: now, lockedUntil: 0 } : entry;
    e.count += 1;
    if (e.count >= 5) {
      e.lockedUntil = now + 15 * 60_000;
      e.count = 0;
      e.firstAt = now;
    }
    fails.set(failKey, e);
    return { error: GENERIC_SCHOOL_CODE_ERROR, code: "invalid" };
  }
  fails.delete(failKey);
  return { school };
}

/**
 * Look up a school by its join code so the teacher can verify the school name
 * before submitting a join request. NEVER creates membership or a request.
 */
export function lookupSchoolByCode(
  teacherId: string,
  rawCode: unknown
): { school: { id: string; name: string } } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const active = activeOrPendingSchoolMembership(teacherId);
  if (active) {
    return {
      error:
        active.status === "approved"
          ? "أنت عضو بالفعل في مدرسة. كل مدرس بينضم لمدرسة واحدة بس"
          : "عندك طلب انضمام قيد المراجعة بالفعل. اسحبه الأول لو عايز تطلب مدرسة تانية",
      code: "conflict",
    };
  }
  const resolved = resolveSchoolByJoinCode(teacherId, rawCode);
  if ("error" in resolved) return resolved;
  return { school: { id: resolved.school.id, name: resolved.school.name } };
}

/**
 * Submit a manager-approved join request to a school using its join code.
 * Entering the code NEVER grants instant membership — status is always 'pending'.
 */
export function requestJoinSchool(
  teacherId: string,
  rawCode: unknown
):
  | { ok: true; status: "pending"; request_id: string; school_id: string; school_name: string }
  | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const active = activeOrPendingSchoolMembership(teacherId);
  if (active) {
    return {
      error:
        active.status === "approved"
          ? "أنت عضو بالفعل في مدرسة. كل مدرس بينضم لمدرسة واحدة بس"
          : "عندك طلب انضمام قيد المراجعة بالفعل. اسحبه الأول لو عايز تطلب مدرسة تانية",
      code: "conflict",
    };
  }
  const resolved = resolveSchoolByJoinCode(teacherId, rawCode);
  if ("error" in resolved) return resolved;
  const { school } = resolved;
  const now = nowIso();
  const prev = db()
    .prepare("SELECT * FROM school_teachers WHERE school_id = ? AND teacher_id = ?")
    .get(school.id, teacherId) as unknown as SchoolMembership | undefined;
  let requestId = prev?.id || `sm-${crypto.randomUUID().slice(0, 12)}`;
  if (prev) {
    db()
      .prepare(
        `UPDATE school_teachers
         SET id = ?, role = 'teacher', status = 'pending', requested_at = ?, decided_at = NULL, decided_by = NULL, ended_at = NULL
         WHERE school_id = ? AND teacher_id = ?`
      )
      .run(requestId, now, school.id, teacherId);
  } else {
    requestId = `sm-${crypto.randomUUID().slice(0, 12)}`;
    db()
      .prepare(
        `INSERT INTO school_teachers (id, school_id, teacher_id, role, status, joined_at, requested_at, decided_at, decided_by, ended_at)
         VALUES (?, ?, ?, 'teacher', 'pending', ?, ?, NULL, NULL, NULL)`
      )
      .run(requestId, school.id, teacherId, now, now);
  }
  logEvent("teacher", teacherId, "school_join_requested", "", null);
  return {
    ok: true,
    status: "pending",
    request_id: requestId,
    school_id: school.id,
    school_name: school.name,
  };
}

/** Teacher withdraws their own pending join request so they may request another school. */
export function withdrawSchoolRequest(
  teacherId: string
): { ok: true; status: "withdrawn"; school_name: string | null } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const pending = db()
    .prepare("SELECT * FROM school_teachers WHERE teacher_id = ? AND status = 'pending' LIMIT 1")
    .get(teacherId) as unknown as SchoolMembership | undefined;
  if (!pending) return { error: "مفيش طلب انضمام قيد المراجعة عشان تسحبه", code: "not_found" };
  const now = nowIso();
  db()
    .prepare("UPDATE school_teachers SET status = 'withdrawn', ended_at = ? WHERE id = ?")
    .run(now, pending.id);
  logEvent("teacher", teacherId, "school_join_withdrawn", "", null);
  return { ok: true, status: "withdrawn", school_name: schoolById(pending.school_id)?.name || null };
}

/** Archive all active classes of a teacher in a school without deleting any student/class data. */
function archiveTeacherSchoolClasses(teacherId: string, schoolId: string, now: string) {
  const d = db();
  d.prepare(
    "UPDATE classes SET archived_at = ?, code_active = 0 WHERE teacher_id = ? AND school_id = ? AND archived_at IS NULL"
  ).run(now, teacherId, schoolId);
  d.prepare(
    `UPDATE class_quiz_schedules SET active = 0
     WHERE class_id IN (SELECT id FROM classes WHERE teacher_id = ? AND school_id = ?)`
  ).run(teacherId, schoolId);
}

/** Manager/coordinator approves or rejects a pending join request for THEIR school only. */
export function decideSchoolRequest(
  managerId: string,
  requestId: string,
  approve: boolean
): { ok: true; status: "approved" | "rejected" } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const mgr = getApprovedSchoolMembership(managerId);
  if (!mgr || mgr.role !== "coordinator") {
    return { error: "الصلاحية دي لمنسق المدرسة بس", code: "forbidden" };
  }
  const req = db()
    .prepare("SELECT * FROM school_teachers WHERE id = ? AND school_id = ?")
    .get(cleanText(requestId, 80), mgr.school_id) as unknown as SchoolMembership | undefined;
  if (!req) return { error: "الطلب ده مش موجود في مدرستك", code: "forbidden" };
  if (req.status !== "pending") return { error: "الطلب ده اتقرر فيه قبل كده", code: "invalid" };
  const now = nowIso();
  if (approve) {
    db()
      .prepare(
        `UPDATE school_teachers
         SET status = 'approved', role = 'teacher', joined_at = ?, decided_at = ?, decided_by = ?, ended_at = NULL
         WHERE id = ?`
      )
      .run(now, now, managerId, req.id);
    logEvent("teacher", managerId, "school_join_approved", "", null);
    return { ok: true, status: "approved" };
  }
  db()
    .prepare(
      `UPDATE school_teachers
       SET status = 'rejected', decided_at = ?, decided_by = ?, ended_at = ?
       WHERE id = ?`
    )
    .run(now, managerId, now, req.id);
  logEvent("teacher", managerId, "school_join_rejected", "", null);
  return { ok: true, status: "rejected" };
}

/**
 * Manager/coordinator removes an approved teacher from THEIR school only.
 * Cuts school & class access immediately and archives the teacher's classes
 * in that school without deleting the teacher account or any student home data.
 */
export function removeSchoolMember(
  managerId: string,
  memberId: string
): { ok: true; status: "removed" } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const mgr = getApprovedSchoolMembership(managerId);
  if (!mgr || mgr.role !== "coordinator") {
    return { error: "الصلاحية دي لمنسق المدرسة بس", code: "forbidden" };
  }
  const target = db()
    .prepare("SELECT * FROM school_teachers WHERE id = ? AND school_id = ? AND status = 'approved'")
    .get(cleanText(memberId, 80), mgr.school_id) as unknown as SchoolMembership | undefined;
  if (!target) return { error: "المدرس ده مش عضو معتمد في مدرستك", code: "forbidden" };
  if (target.teacher_id === managerId || target.role === "coordinator") {
    return { error: "ما ينفعش تزيل منسق المدرسة من هنا", code: "invalid" };
  }
  const now = nowIso();
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    d.prepare(
      `UPDATE school_teachers
       SET status = 'removed', decided_at = ?, decided_by = ?, ended_at = ?
       WHERE id = ?`
    ).run(now, managerId, now, target.id);
    archiveTeacherSchoolClasses(target.teacher_id, mgr.school_id, now);
    d.exec("COMMIT");
  } catch (err) {
    try { d.exec("ROLLBACK"); } catch { /* ignore */ }
    throw err;
  }
  logEvent("teacher", managerId, "school_member_removed", "", null);
  return { ok: true, status: "removed" };
}

/**
 * Teacher leaves their approved school. Cuts access immediately and archives
 * their classes in that school (preserving student & class records).
 * A coordinator cannot leave while other approved teachers remain in the school.
 */
export function leaveSchool(
  teacherId: string
): { ok: true; status: "left"; school_name: string | null } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const membership = getApprovedSchoolMembership(teacherId);
  if (!membership) return { error: "أنت مش عضو معتمد في أي مدرسة", code: "no_school" };
  if (membership.role === "coordinator") {
    const others = db()
      .prepare(
        "SELECT COUNT(*) AS n FROM school_teachers WHERE school_id = ? AND status = 'approved' AND teacher_id != ?"
      )
      .get(membership.school_id, teacherId) as { n: number };
    if (others.n > 0) {
      return {
        error: "ما ينفعش تغادر المدرسة وأنت منسقها وفيه مدرسين معتمدين فيها. تواصل مع إدارة المنصة لتغيير المنسق أو إنهاء عضويتك",
        code: "conflict",
      };
    }
  }
  const now = nowIso();
  const schoolName = schoolById(membership.school_id)?.name || null;
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    d.prepare("UPDATE school_teachers SET status = 'left', ended_at = ? WHERE id = ?").run(now, membership.id);
    archiveTeacherSchoolClasses(teacherId, membership.school_id, now);
    if (membership.role === "coordinator") {
      d.prepare("UPDATE schools SET code_active = 0 WHERE id = ?").run(membership.school_id);
    }
    d.exec("COMMIT");
  } catch (err) {
    try { d.exec("ROLLBACK"); } catch { /* ignore */ }
    throw err;
  }
  logEvent("teacher", teacherId, "school_member_left", "", null);
  return { ok: true, status: "left", school_name: schoolName };
}

export interface SchoolPendingRequestItem {
  id: string;
  teacher_name: string;
  status: "pending";
  requested_at: string;
}

export interface SchoolMemberItem {
  id: string;
  name: string;
  role: "coordinator" | "teacher";
  joined_at: string;
  classes_count: number;
  students_count: number;
}

/** Coordinator only: pending join requests for THEIR school (teacher name, status, date only). */
export function listSchoolPendingRequests(managerId: string, schoolId: string): SchoolPendingRequestItem[] | null {
  const mgr = approvedSchoolMembershipFor(schoolId, managerId);
  if (!mgr || mgr.role !== "coordinator") return null;
  const rows = db()
    .prepare(
      "SELECT * FROM school_teachers WHERE school_id = ? AND status = 'pending' ORDER BY COALESCE(requested_at, joined_at) ASC"
    )
    .all(schoolId) as unknown as SchoolMembership[];
  return rows.map((r) => ({
    id: r.id,
    teacher_name: teacherName(r.teacher_id),
    status: "pending" as const,
    requested_at: r.requested_at || r.joined_at,
  }));
}

/** Coordinator only: approved members of THEIR school with aggregate counts only. */
export function listSchoolMembers(managerId: string, schoolId: string): SchoolMemberItem[] | null {
  const mgr = approvedSchoolMembershipFor(schoolId, managerId);
  if (!mgr || mgr.role !== "coordinator") return null;
  const rows = db()
    .prepare("SELECT * FROM school_teachers WHERE school_id = ? AND status = 'approved' ORDER BY joined_at ASC")
    .all(schoolId) as unknown as SchoolMembership[];
  const activeClasses = schoolClasses(schoolId);
  return rows.map((r) => {
    const mine = activeClasses.filter((c) => c.teacher_id === r.teacher_id);
    return {
      id: r.id,
      name: teacherName(r.teacher_id),
      role: r.role,
      joined_at: r.joined_at,
      classes_count: mine.length,
      students_count: mine.reduce((sum, c) => sum + approvedMembers(c.id).length, 0),
    };
  });
}

/** Coordinator only: "deactivate" (cancel), "activate", or "rotate" (new code). */
export function updateSchoolCode(
  teacherId: string,
  schoolId: string,
  action: "deactivate" | "activate" | "rotate"
): { school: PublicSchool } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const school = schoolById(schoolId);
  const membership = school ? approvedSchoolMembershipFor(school.id, teacherId) : null;
  if (!school || !membership || membership.role !== "coordinator") {
    return { error: "كود المدرسة بيتحكم فيه منسق المدرسة بس", code: "forbidden" };
  }
  if (action === "rotate") {
    db().prepare("UPDATE schools SET join_code = ?, code_active = 1 WHERE id = ?").run(generateJoinCode(), school.id);
    logEvent("teacher", teacherId, "school_code_rotated", "", null);
  } else if (action === "deactivate") {
    db().prepare("UPDATE schools SET code_active = 0 WHERE id = ?").run(school.id);
    logEvent("teacher", teacherId, "school_code_deactivated", "", null);
  } else {
    db().prepare("UPDATE schools SET code_active = 1 WHERE id = ?").run(school.id);
    logEvent("teacher", teacherId, "school_code_activated", "", null);
  }
  return { school: publicSchool(schoolById(school.id)!, "coordinator") };
}

/** Link one of the teacher's OWN active classes to their ONE approved school. */
export function linkClassToSchool(
  teacherId: string,
  classId: string,
  schoolId: string | null
): { class: PublicClass } | { error: string; code?: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة", code: "flag_off" };
  const membership = getApprovedSchoolMembership(teacherId);
  if (!membership) return { error: NO_APPROVED_SCHOOL_ERROR, code: "no_school" };
  if (!schoolId || schoolId !== membership.school_id) {
    return { error: "كل فصل لازم يكون مربوط بمدرستك المعتمدة بس", code: "forbidden" };
  }
  const cls = resolveTeacherClass(teacherId, classId);
  if (!cls) return { error: "الفصل ده مش من فصولك", code: "forbidden" };
  db().prepare("UPDATE classes SET school_id = ? WHERE id = ?").run(membership.school_id, cls.id);
  logEvent("teacher", teacherId, "class_linked_school", cls.id, null);
  return { class: publicClass(classById(cls.id)!) };
}

function schoolClasses(schoolId: string): ClassRow[] {
  return db()
    .prepare("SELECT * FROM classes WHERE school_id = ? AND archived_at IS NULL ORDER BY created_at ASC, id ASC")
    .all(schoolId) as unknown as ClassRow[];
}

export interface SchoolHonorEntry {
  rank: number;
  first_name: string;
  avatar: string;
  class_name: string;
  class_points: number;
}

/**
 * School honor board: one entry per approved membership in an active school class,
 * ranked by that class's points. First name + avatar + class name only.
 */
function schoolHonorBoard(
  schoolId: string
): Array<SchoolHonorEntry & { child_id: string; class_id: string }> {
  const entries: Array<Omit<SchoolHonorEntry, "rank"> & { child_id: string; class_id: string; average: number }> = [];
  for (const cls of schoolClasses(schoolId)) {
    const stats = classStatsByChild(cls.id);
    for (const m of approvedMembers(cls.id)) {
      const child = getChildById(m.child_id);
      entries.push({
        child_id: m.child_id,
        class_id: cls.id,
        first_name: firstNameOf(child?.name || ""),
        avatar: child?.avatar || "🙂",
        class_name: cls.name,
        class_points: stats.get(m.child_id)?.points || 0,
        average: stats.get(m.child_id)?.average_pct ?? -1,
      });
    }
  }
  entries.sort(
    (a, b) =>
      b.class_points - a.class_points ||
      b.average - a.average ||
      a.first_name.localeCompare(b.first_name, "ar") ||
      a.class_name.localeCompare(b.class_name, "ar")
  );
  return entries.map((e, i) => ({
    rank: i + 1,
    child_id: e.child_id,
    class_id: e.class_id,
    first_name: e.first_name,
    avatar: e.avatar,
    class_name: e.class_name,
    class_points: e.class_points,
  }));
}

export interface SchoolClassComparison {
  class_id: string;
  class_name: string;
  subject: string;
  grade_level: string;
  teacher_name: string;
  students_count: number;
  /** Mean of students' class averages (students with a finished quiz). */
  average_pct: number | null;
  /** Total class points divided by approved students. */
  average_points: number;
  is_mine: boolean;
}

function schoolComparisons(schoolId: string, viewerTeacherId: string): SchoolClassComparison[] {
  const out = schoolClasses(schoolId).map((cls) => {
    const members = approvedMembers(cls.id);
    const stats = classStatsByChild(cls.id);
    const averages = members
      .map((m) => stats.get(m.child_id)?.average_pct)
      .filter((v): v is number => v !== null && v !== undefined);
    const totalPoints = members.reduce((sum, m) => sum + (stats.get(m.child_id)?.points || 0), 0);
    return {
      class_id: cls.id,
      class_name: cls.name,
      subject: cls.subject,
      grade_level: cls.grade_level,
      teacher_name: teacherName(cls.teacher_id),
      students_count: members.length,
      average_pct: averages.length
        ? Math.round(averages.reduce((a, b) => a + b, 0) / averages.length)
        : null,
      average_points: members.length ? Math.round((totalPoints / members.length) * 10) / 10 : 0,
      is_mine: cls.teacher_id === viewerTeacherId,
    };
  });
  out.sort((a, b) => b.average_points - a.average_points || a.class_name.localeCompare(b.class_name, "ar"));
  return out;
}

/**
 * What an APPROVED teacher in the school sees. Any approved member: school
 * honor board (full) + aggregate class comparisons. Coordinator additionally:
 * pending join requests (teacher name, status, date), approved members list
 * (aggregate class/student counts), and archived classes count — never another
 * teacher's individual students or any student home/family data. Non-members
 * (including pending/rejected/removed/left) get null.
 */
export function getSchoolOverview(teacherId: string, schoolId: string) {
  const school = schoolById(schoolId);
  if (!school) return null;
  const membership = approvedSchoolMembershipFor(schoolId, teacherId);
  if (!membership) return null;
  const isCoordinator = membership.role === "coordinator";
  const comparisons = schoolComparisons(schoolId, teacherId);
  const teachers = isCoordinator ? listSchoolMembers(teacherId, schoolId) : null;
  const pendingRequests = isCoordinator ? listSchoolPendingRequests(teacherId, schoolId) : null;
  const archivedClassesCount = isCoordinator
    ? (
        db()
          .prepare("SELECT COUNT(*) AS n FROM classes WHERE school_id = ? AND archived_at IS NOT NULL")
          .get(schoolId) as { n: number }
      ).n
    : null;
  return {
    school: publicSchool(school, membership.role),
    honor: schoolHonorBoard(schoolId).map(({ child_id: _c, class_id: _cl, ...rest }) => rest),
    comparisons,
    teachers,
    pending_requests: pendingRequests,
    classes: isCoordinator ? comparisons : null,
    archived_classes_count: archivedClassesCount,
  };
}
