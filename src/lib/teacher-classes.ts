import crypto from "node:crypto";
import { getChildById, getDb, getSetting, libraryIdForChild, setSetting } from "./db";
import { canonicalGradeValue, GRADE_OPTIONS } from "./grades";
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
 * Teacher classes (phase 1): one class per teacher, students join with a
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
    teacher_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    grade_level TEXT NOT NULL DEFAULT '',
    join_code TEXT NOT NULL UNIQUE,
    code_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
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
`;

let schemaReady = false;
export function ensureTeacherClassesSchema() {
  if (schemaReady) return;
  getDb().exec(TEACHER_CLASSES_DDL);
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
  name: string;
  subject: string;
  grade_level: string;
  join_code: string;
  code_active: number;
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

function classByTeacher(teacherId: string): ClassRow | null {
  return (
    (db().prepare("SELECT * FROM classes WHERE teacher_id = ?").get(teacherId) as unknown as ClassRow | undefined) || null
  );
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
    const taken = db().prepare("SELECT 1 AS x FROM classes WHERE join_code = ?").get(code);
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
  input: { name: string; subject: string; grade_level: string }
): { class: PublicClass } | { error: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة" };
  const name = cleanText(input.name, 80);
  const subject = cleanText(input.subject, 60);
  const grade = canonicalGradeValue(cleanText(input.grade_level, 60));
  if (!name) return { error: "اكتب اسم الفصل" };
  if (!subject) return { error: "اكتب المادة" };
  if (!GRADE_OPTIONS.some((g) => g.value === grade)) return { error: "اختر صف الفصل" };
  if (classByTeacher(teacher.id)) {
    return { error: "عندك فصل بالفعل. في المرحلة دي كل مدرس له فصل واحد بس" };
  }
  const id = `cls-${crypto.randomUUID().slice(0, 12)}`;
  db()
    .prepare(
      "INSERT INTO classes (id, teacher_id, name, subject, grade_level, join_code, code_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)"
    )
    .run(id, teacher.id, name, subject, grade, generateJoinCode(), nowIso());
  logEvent("teacher", teacher.id, "class_created", id, null);
  return { class: publicClass(classById(id)!) };
}

export interface PublicClass {
  id: string;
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
  action: "deactivate" | "activate" | "rotate"
): { class: PublicClass } | { error: string } {
  const cls = classByTeacher(teacherId);
  if (!cls) return { error: "معندكش فصل لسه" };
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
          .prepare("SELECT * FROM classes WHERE join_code = ? AND code_active = 1")
          .get(code) as unknown as ClassRow | undefined)
      : undefined;
  if (!cls) {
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
    .get(cls.id, childId) as unknown as MemberRow | undefined;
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
      .run(`cm-${crypto.randomUUID().slice(0, 12)}`, cls.id, childId, now);
  }
  logEvent("student", childId, "join_requested", cls.id, childId);
  return { ok: true, status: "pending", class_name: cls.name, teacher_name: teacherName(cls.teacher_id) };
}

export function decideMember(
  teacherId: string,
  memberId: string,
  approve: boolean
): { ok: true; status: string } | { error: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة" };
  const cls = classByTeacher(teacherId);
  if (!cls) return { error: "معندكش فصل لسه" };
  const member = db()
    .prepare("SELECT * FROM class_members WHERE id = ? AND class_id = ?")
    .get(memberId, cls.id) as unknown as MemberRow | undefined;
  if (!member) return { error: "الطلب ده مش موجود في فصلك" };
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

export function getTeacherDashboard(teacherId: string) {
  const cls = classByTeacher(teacherId);
  if (!cls) return { class: null, pending: [], students: [], honor: [], quizzes: [] };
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
    class: publicClass(cls),
    pending,
    students,
    honor: honorBoard(cls.id).map(({ child_id: _childId, ...rest }) => rest),
    quizzes: listTeacherClassQuizzes(teacherId),
  };
}

function classQuizIds(classId: string): Set<string> {
  const rows = db().prepare("SELECT quiz_id FROM class_quizzes WHERE class_id = ?").all(classId) as Array<{
    quiz_id: string;
  }>;
  return new Set(rows.map((r) => r.quiz_id));
}

/** The teacher's class quizzes only, students by first name, no child ids/XP. */
export function listTeacherClassQuizzes(teacherId: string) {
  const cls = classByTeacher(teacherId);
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

export function getTeacherClassQuizDetail(teacherId: string, quizId: string) {
  const cls = classByTeacher(teacherId);
  if (!cls || !classQuizIds(cls.id).has(quizId)) return null;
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
export function getTeacherQuizOptions(teacherId: string) {
  const cls = classByTeacher(teacherId);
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
}

export function createClassQuiz(
  teacher: { id: string },
  input: CreateClassQuizInput
): { id: string; bankShort: number; assigned: number } | { error: string } {
  if (!teacherClassesEnabled()) return { error: "ميزة الفصول مش مفعّلة" };
  const cls = classByTeacher(teacher.id);
  if (!cls) return { error: "اعمل فصلك الأول" };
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
              c.teacher_id AS teacher_id
       FROM class_members m JOIN classes c ON c.id = m.class_id
       WHERE m.child_id = ? AND m.status IN ('pending','approved')
       ORDER BY m.requested_at DESC`
    )
    .all(childId) as unknown as Array<
    MemberRow & { class_name: string; class_subject: string; class_grade: string; teacher_id: string }
  >;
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
      return {
        class_id: m.class_id,
        class_name: m.class_name,
        subject: m.class_subject,
        grade_level: m.class_grade,
        teacher_name: teacherName(m.teacher_id),
        status: m.status,
        requested_at: m.requested_at,
        honor,
      };
    }),
  };
}

export function getParentClassOverview(parentId: string) {
  const rows = db()
    .prepare(
      `SELECT m.*, c.name AS class_name, c.subject AS class_subject, c.teacher_id AS teacher_id,
              ch.name AS child_name, ch.avatar AS child_avatar
       FROM class_members m
       JOIN classes c ON c.id = m.class_id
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
    }
  >;
  return {
    memberships: rows.map((m) => ({
      child_id: m.child_id,
      child_name: m.child_name,
      child_avatar: m.child_avatar,
      class_id: m.class_id,
      class_name: m.class_name,
      subject: m.class_subject,
      teacher_name: teacherName(m.teacher_id),
      status: m.status,
      parent_blocked: m.parent_blocked === 1,
      is_new_alert: m.status === "approved" && !m.parent_seen_at,
      requested_at: m.requested_at,
      decided_at: m.decided_at,
    })),
  };
}
