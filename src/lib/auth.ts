import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  archivedFolderIds,
  childMayAccessOwner,
  getCardOwnerChildId,
  getChildById,
  getChildPasswordVersion,
  getFolderOwnerChildId,
  getLegacyChildPasswordVersion,
  getParentSessionVersion,
  getMediaOwnerChildId,
  getParentById,
  getQuestionOwnerChildId,
  getSetting,
  getWordOwnerChildId,
  hasAnyStudentCredentials,
  parentMayAccessOwner,
  resolveChildId,
  setSetting,
} from "./db";
import {
  getApprovedSchoolMembership,
  NO_APPROVED_SCHOOL_ERROR,
  teacherClassesEnabled,
} from "./teacher-classes";
import type { ParentAccount } from "./types";

export const PARENT_COOKIE_NAME = "rafeeq_parent_session";
export const STUDENT_COOKIE_NAME = "rafeeq_student_session";
export const ACTIVE_CHILD_COOKIE = "rafeeq_active_child";
export const OAUTH_STATE_COOKIE_NAME = "rafeeq_google_oauth";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const STUDENT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export interface ChildAccessContext {
  childId: string | null;
  parentId: string | null;
  isParent: boolean;
  isOwner: boolean;
  isTeacher: boolean;
  isStudent: boolean;
  loginRequired: boolean;
  hasConfiguredStudents: boolean;
}

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  // Persist a random instance secret in SQLite so sessions survive server restarts on Contabo
  let dbSecret = getSetting("instance_session_secret");
  if (!dbSecret) {
    dbSecret = crypto.randomBytes(32).toString("hex");
    setSetting("instance_session_secret", dbSecret);
  }
  return dbSecret;
}

export function hashPin(pin: string, salt?: string): { salt: string; hash: string } {
  const s = salt || crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pin, s, 32).toString("hex");
  return { salt: s, hash };
}

export function verifyPin(pin: string): boolean {
  const storedSalt = getSetting("parent_pin_salt");
  const storedHash = getSetting("parent_pin_hash");
  if (!storedSalt || !storedHash) return false;

  const derived = crypto.scryptSync(pin, storedSalt, 32);
  const expected = Buffer.from(storedHash, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function createSessionToken(parentId = "parent-owner"): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const sv = getParentSessionVersion(parentId);
  const payload = Buffer.from(
    JSON.stringify({ role: "parent", parentId, exp, sv })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined
): { parentId: string; sv: number } | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      role?: string;
      parentId?: unknown;
      exp?: number;
      sv?: unknown;
    };
    if (parsed.role !== "parent" || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    const parentId =
      typeof parsed.parentId === "string" && parsed.parentId.trim()
        ? parsed.parentId.trim()
        : "parent-owner";
    const sv = typeof parsed.sv === "number" && Number.isFinite(parsed.sv) ? parsed.sv : 0;
    return { parentId, sv };
  } catch {
    return null;
  }
}

export async function getAuthenticatedParent(): Promise<ParentAccount | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PARENT_COOKIE_NAME)?.value;
  const parsed = verifySessionToken(token);
  if (!parsed) return null;
  const parent = getParentById(parsed.parentId);
  if (!parent || parent.status !== "active") return null;
  // Revoked sessions (logout everywhere / PIN change / account disabled) bump the version
  if (getParentSessionVersion(parent.id) !== parsed.sv) return null;
  return parent;
}

export async function isParentAuthenticated(): Promise<boolean> {
  return Boolean(await getAuthenticatedParent());
}

export async function requireParentSession(): Promise<{
  parent: ParentAccount | null;
  error: NextResponse | null;
}> {
  const parent = await getAuthenticatedParent();
  if (!parent) {
    return {
      parent: null,
      error: NextResponse.json(
        { error: "يجب تسجيل دخول ولي الأمر أولاً" },
        { status: 401 }
      ),
    };
  }
  // A teacher is not a parent: every parent API stays closed to them.
  if (parent.role === "teacher") {
    return {
      parent: null,
      error: NextResponse.json(
        { error: "حساب المدرس مالوش صلاحية ولي أمر", code: "teacher" },
        { status: 403 }
      ),
    };
  }
  return { parent, error: null };
}

/** An active teacher account, with the teacher-classes feature switched on. */
export async function requireTeacherSession(): Promise<{
  teacher: ParentAccount | null;
  error: NextResponse | null;
}> {
  const parent = await getAuthenticatedParent();
  if (!parent) {
    return {
      teacher: null,
      error: NextResponse.json({ error: "سجّل دخولك بحساب جوجل الأول", code: "login" }, { status: 401 }),
    };
  }
  if (parent.role !== "teacher") {
    return {
      teacher: null,
      error: NextResponse.json(
        { error: "حسابك مش معتمد كمدرس. كلّم إدارة رفيق عشان تعتمدك", code: "not_teacher" },
        { status: 403 }
      ),
    };
  }
  if (!teacherClassesEnabled()) {
    return {
      teacher: null,
      error: NextResponse.json({ error: "ميزة الفصول مش مفعّلة حالياً", code: "flag_off" }, { status: 403 }),
    };
  }
  return { teacher: parent, error: null };
}

/**
 * An active teacher account, with teacher-classes ON, AND a live-checked
 * approved school membership. Used by every teacher work route so pending,
 * rejected, withdrawn, removed, left, or school-less teachers are denied
 * immediately with 403 (zero cached session permissions).
 */
export async function requireApprovedSchoolTeacherSession(): Promise<{
  teacher: ParentAccount | null;
  schoolId: string | null;
  schoolRole: "coordinator" | "teacher" | null;
  error: NextResponse | null;
}> {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) {
    return { teacher: null, schoolId: null, schoolRole: null, error };
  }
  const membership = getApprovedSchoolMembership(teacher.id);
  if (!membership) {
    return {
      teacher: null,
      schoolId: null,
      schoolRole: null,
      error: NextResponse.json(
        { error: NO_APPROVED_SCHOOL_ERROR, code: "no_approved_school" },
        { status: 403 }
      ),
    };
  }
  return {
    teacher,
    schoolId: membership.school_id,
    schoolRole: membership.role,
    error: null,
  };
}

export async function requireOwnerSession(): Promise<{
  parent: ParentAccount | null;
  error: NextResponse | null;
}> {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return { parent: null, error };
  if (parent.role !== "owner") {
    return {
      parent: null,
      error: NextResponse.json(
        { error: "هذا القسم متاح لمالك النظام فقط" },
        { status: 403 }
      ),
    };
  }
  return { parent, error: null };
}

export async function requireParentAuth(): Promise<NextResponse | null> {
  const { error } = await requireParentSession();
  return error;
}

/**
 * Session cookies are Secure in production by default. COOKIE_SECURE=false
 * is an explicit opt-out for local HTTP testing only — a missing variable
 * must never silently downgrade production cookies to plain HTTP.
 */
export function cookieSecure(): boolean {
  return process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false";
}

export function attachParentSessionCookie(res: NextResponse, parentId = "parent-owner") {
  const token = createSessionToken(parentId);
  res.cookies.set(PARENT_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
    secure: cookieSecure(),
  });
}

export function clearParentSessionCookie(res: NextResponse) {
  res.cookies.set(PARENT_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function isGoogleOAuthConfigured(): boolean {
  const id = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const secret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  const isValid = (v: string) =>
    v.length >= 10 && !v.includes("...") && !v.toLowerCase().startsWith("your-");
  return isValid(id) && isValid(secret);
}

export function getAppBaseUrl(request: Request): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || "";
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "";
  const host = request.headers.get("host")?.trim() || "";
  const effectiveHost = forwardedHost || host;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(effectiveHost)) {
    return `http://${effectiveHost}`;
  }
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  if (forwardedHost) {
    return `${forwardedProto || "https"}://${forwardedHost}`;
  }
  return new URL(request.url).origin;
}

export function createOAuthStateToken(state: string, codeVerifier: string): string {
  const exp = Date.now() + OAUTH_STATE_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ state, codeVerifier, exp })).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyOAuthStateToken(
  token: string | undefined
): { state: string; codeVerifier: string } | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      state?: unknown;
      codeVerifier?: unknown;
      exp?: number;
    };
    if (
      !parsed.exp ||
      parsed.exp < Date.now() ||
      typeof parsed.state !== "string" ||
      !parsed.state ||
      typeof parsed.codeVerifier !== "string" ||
      !parsed.codeVerifier
    ) {
      return null;
    }
    return { state: parsed.state, codeVerifier: parsed.codeVerifier };
  } catch {
    return null;
  }
}

export function attachOAuthStateCookie(res: NextResponse, state: string, codeVerifier: string) {
  const token = createOAuthStateToken(state, codeVerifier);
  res.cookies.set(OAUTH_STATE_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(OAUTH_STATE_TTL_MS / 1000),
    secure: cookieSecure(),
  });
}

export function clearOAuthStateCookie(res: NextResponse) {
  res.cookies.set(OAUTH_STATE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function createStudentSessionToken(childId: string, passwordVersion: string): string {
  const exp = Date.now() + STUDENT_SESSION_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ role: "student", childId, pv: passwordVersion, exp })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyStudentSessionToken(
  token: string | undefined
): { childId: string; pv: string } | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      role?: string;
      childId?: unknown;
      pv?: unknown;
      exp?: number;
    };
    if (
      parsed.role !== "student" ||
      !parsed.exp ||
      parsed.exp < Date.now() ||
      typeof parsed.childId !== "string" ||
      !parsed.childId ||
      typeof parsed.pv !== "string" ||
      !parsed.pv
    ) {
      return null;
    }
    return { childId: parsed.childId, pv: parsed.pv };
  } catch {
    return null;
  }
}

export async function getAuthenticatedStudentId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(STUDENT_COOKIE_NAME)?.value;
  const parsed = verifyStudentSessionToken(token);
  if (!parsed) return null;

  const currentVersion = getChildPasswordVersion(parsed.childId);
  if (!currentVersion) return null;
  if (currentVersion !== parsed.pv) {
    // Accept cookies issued before the pv format change (legacy hash-prefix version)
    const legacy = getLegacyChildPasswordVersion(parsed.childId);
    if (!legacy || legacy !== parsed.pv) return null;
  }
  return parsed.childId;
}

export function attachStudentSessionCookie(
  res: NextResponse,
  childId: string,
  passwordVersion: string
) {
  const token = createStudentSessionToken(childId, passwordVersion);
  res.cookies.set(STUDENT_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(STUDENT_SESSION_TTL_MS / 1000),
    secure: cookieSecure(),
  });
}

export function clearStudentSessionCookie(res: NextResponse) {
  res.cookies.set(STUDENT_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

async function readRequestedChildId(request?: Request): Promise<string | null> {
  let requested: string | null = null;
  if (request) {
    try {
      const { searchParams } = new URL(request.url);
      requested = searchParams.get("childId");
    } catch {
      requested = null;
    }
  }
  if (!requested) {
    const cookieStore = await cookies();
    requested = cookieStore.get(ACTIVE_CHILD_COOKIE)?.value || null;
  }
  return requested;
}

export async function resolveChildAccess(request?: Request): Promise<ChildAccessContext> {
  const parent = await getAuthenticatedParent();
  const hasConfiguredStudents = hasAnyStudentCredentials();

  if (parent) {
    // A teacher never resolves to a child — not even a leftover starter
    // child from before their account was converted.
    if (parent.role === "teacher") {
      return {
        childId: null,
        parentId: null,
        isParent: false,
        isOwner: false,
        isTeacher: true,
        isStudent: false,
        loginRequired: true,
        hasConfiguredStudents,
      };
    }
    const requested = await readRequestedChildId(request);
    const scopedChildId = resolveChildId(requested, parent.id);
    return {
      childId: scopedChildId || null,
      parentId: parent.id,
      isParent: true,
      isOwner: parent.role === "owner",
      isTeacher: false,
      isStudent: false,
      loginRequired: true,
      hasConfiguredStudents,
    };
  }

  const studentId = await getAuthenticatedStudentId();
  if (studentId) {
    return {
      childId: studentId,
      parentId: null,
      isParent: false,
      isOwner: false,
      isTeacher: false,
      isStudent: true,
      loginRequired: true,
      hasConfiguredStudents,
    };
  }

  return {
    childId: null,
    parentId: null,
    isParent: false,
    isOwner: false,
    isTeacher: false,
    isStudent: false,
    loginRequired: true,
    hasConfiguredStudents,
  };
}

export async function requireChildAccess(
  request?: Request
): Promise<{ access: ChildAccessContext; error: NextResponse | null }> {
  const access = await resolveChildAccess(request);
  if (!access.childId) {
    return {
      access,
      error: NextResponse.json(
        { error: "يجب تسجيل دخول الطالب أولاً", loginRequired: true },
        { status: 401 }
      ),
    };
  }
  return { access, error: null };
}

export async function requireFolderAccess(
  folderId: string,
  request?: Request
): Promise<{ access: ChildAccessContext; error: NextResponse | null }> {
  const { access, error } = await requireChildAccess(request);
  if (error) {
    return { access, error };
  }

  const ownerChildId = getFolderOwnerChildId(folderId);
  if (!ownerChildId) {
    return {
      access,
      error: NextResponse.json({ error: "المجلد غير موجود" }, { status: 404 }),
    };
  }

  if (access.isParent) {
    if (!parentMayAccessOwner(ownerChildId, access.parentId)) {
      return {
        access,
        error: NextResponse.json({ error: "لا يمكنك عرض مجلدات حساب آخر" }, { status: 403 }),
      };
    }
  } else if (!childMayAccessOwner(ownerChildId, access.childId)) {
    return {
      access,
      error: NextResponse.json({ error: "لا يمكنك عرض ملفات طالب آخر" }, { status: 403 }),
    };
  }

  // Term-archived folder: hidden from the student even by direct link
  // (parent access above is unaffected). Archiving deletes nothing.
  if (!access.isParent && access.childId && archivedFolderIds(access.childId).has(folderId)) {
    return {
      access,
      error: NextResponse.json(
        { error: "المادة دي من الترم الأول واتأرشفت بعد بدء الترم الثاني", archived: true },
        { status: 404 }
      ),
    };
  }

  return { access, error: null };
}

async function requireParentOwnsResource(
  resourceId: string,
  lookupOwnerId: (id: string) => string | null,
  notFoundError: string
): Promise<{ parent: ParentAccount | null; error: NextResponse | null }> {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return { parent: null, error };

  // Owner = a child id, or a shared grade library id ("lib:m2").
  const ownerId = lookupOwnerId(resourceId);
  if (!ownerId) {
    return { parent: null, error: NextResponse.json({ error: notFoundError }, { status: 404 }) };
  }
  if (!parentMayAccessOwner(ownerId, parent.id)) {
    return {
      parent: null,
      error: NextResponse.json({ error: "غير مصرح بالوصول لمحتوى حساب آخر" }, { status: 403 }),
    };
  }
  return { parent, error: null };
}

export function requireParentOwnsChild(childId: string) {
  return requireParentOwnsResource(childId, (id) => (getChildById(id) ? id : null), "ملف الطفل غير موجود");
}

export function requireParentOwnsFolder(folderId: string) {
  return requireParentOwnsResource(folderId, getFolderOwnerChildId, "المجلد غير موجود");
}

export function requireParentOwnsWord(wordId: string) {
  return requireParentOwnsResource(wordId, getWordOwnerChildId, "الكلمة غير موجودة");
}

export function requireParentOwnsCard(cardId: string) {
  return requireParentOwnsResource(cardId, getCardOwnerChildId, "البطاقة غير موجودة");
}

export function requireParentOwnsQuestion(questionId: string) {
  return requireParentOwnsResource(questionId, getQuestionOwnerChildId, "السؤال غير موجود");
}

export function requireParentOwnsMedia(mediaId: string) {
  return requireParentOwnsResource(mediaId, getMediaOwnerChildId, "ملف الشرح غير موجود");
}

export async function getActiveChildId(request?: Request): Promise<string> {
  const access = await resolveChildAccess(request);
  if (access.childId) return access.childId;
  // Only a parent falls back to their first child. A teacher (or nobody)
  // must never fall back to some other family's child.
  return access.isParent && access.parentId ? resolveChildId(null, access.parentId) : "";
}

export function attachActiveChildCookie(res: NextResponse, childId: string) {
  res.cookies.set(ACTIVE_CHILD_COOKIE, childId, {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
}

export function clearActiveChildCookie(res: NextResponse) {
  res.cookies.set(ACTIVE_CHILD_COOKIE, "", {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
