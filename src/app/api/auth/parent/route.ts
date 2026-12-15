import { NextResponse } from "next/server";
import {
  attachParentSessionCookie,
  clearActiveChildCookie,
  clearParentSessionCookie,
  clearStudentSessionCookie,
  getAuthenticatedParent,
  hashPin,
  isGoogleOAuthConfigured,
  requireOwnerSession,
  verifyPin,
} from "@/lib/auth";
import { bumpParentSessionVersion, getDb, getSetting, setSetting } from "@/lib/db";
import {
  clearLoginFailures,
  getClientIp,
  getLoginLockMs,
  lockedMessage,
  recordLoginFailure,
} from "@/lib/rate-limit";

const PIN_SCOPE = "parent-pin";
const PIN_ACCOUNT = "parent-owner";

/** First-run setup is only open while no owner can sign in another way. */
function isFirstRunSetupOpen(): boolean {
  if (getSetting("pin_configured") === "1") return false;
  if ((process.env.OWNER_EMAIL || "").trim()) return false;
  const linkedOwner = getDb()
    .prepare("SELECT id FROM parents WHERE role = 'owner' AND google_sub IS NOT NULL LIMIT 1")
    .get() as { id: string } | undefined;
  return !linkedOwner;
}
import { getMaskedApiKeys } from "@/lib/gemini";
import { parentQuizzesEnabledFor } from "@/lib/parent-quizzes";
import { teacherClassesEnabled } from "@/lib/teacher-classes";
import { scienceLabEnabledFor } from "@/lib/science-lab";
import { studyPlanEnabledFor } from "@/lib/study-plan";

export async function GET() {
  const parent = await getAuthenticatedParent();
  const authenticated = Boolean(parent);
  const isOwner = parent?.role === "owner";
  const { count, maskedKeys, maskedKey } = getMaskedApiKeys();

  return NextResponse.json({
    authenticated,
    parent,
    isOwner,
    googleAuthConfigured: isGoogleOAuthConfigured(),
    pinConfigured: getSetting("pin_configured") === "1",
    childName: isOwner ? getSetting("child_name") || "بطل المذاكرة" : parent?.name || "بطل المذاكرة",
    geminiModel: isOwner
      ? getSetting("gemini_extract_model") ||
        getSetting("gemini_model") ||
        process.env.GEMINI_EXTRACT_MODEL ||
        process.env.GEMINI_MODEL ||
        "gemini-3.8-flash"
      : "",
    geminiExtractModel: isOwner
      ? getSetting("gemini_extract_model") ||
        getSetting("gemini_model") ||
        process.env.GEMINI_EXTRACT_MODEL ||
        process.env.GEMINI_MODEL ||
        "gemini-3.8-flash"
      : "",
    geminiSmartModel: isOwner
      ? getSetting("gemini_smart_model") || process.env.GEMINI_SMART_MODEL || "gemini-4-hydrogen"
      : "",
    ttsAccent: (getSetting("tts_accent") === "en-GB" ? "en-GB" : "en-US") as "en-US" | "en-GB",
    soundEnabled: getSetting("sound_enabled") !== "0",
    battleEnabled: getSetting("battle_enabled") !== "0",
    hasGeminiKey: count > 0,
    maskedKey: isOwner ? maskedKey : "",
    geminiKeysCount: isOwner ? count : 0,
    maskedKeys: isOwner ? maskedKeys : [],
    parentQuizzesEnabled: parentQuizzesEnabledFor(parent),
    teacherClassesEnabled: teacherClassesEnabled(),
    isTeacher: parent?.role === "teacher",
    studyPlanEnabled: studyPlanEnabledFor(parent),
    scienceLabEnabled: scienceLabEnabledFor(parent),
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: "login" | "logout" | "logout_all" | "setup" | "change_pin";
      pin?: string;
      newPin?: string;
      childName?: string;
      geminiApiKey?: string;
    };

    if (body.action === "logout") {
      const res = NextResponse.json({ ok: true, authenticated: false });
      clearParentSessionCookie(res);
      clearStudentSessionCookie(res);
      clearActiveChildCookie(res);
      return res;
    }

    if (body.action === "logout_all") {
      const current = await getAuthenticatedParent();
      if (current) bumpParentSessionVersion(current.id);
      const res = NextResponse.json({ ok: true, authenticated: false });
      clearParentSessionCookie(res);
      clearStudentSessionCookie(res);
      clearActiveChildCookie(res);
      return res;
    }

    const ip = getClientIp(request);
    const lockMs = getLoginLockMs(PIN_SCOPE, PIN_ACCOUNT, ip);
    if (lockMs > 0 && body.action !== "change_pin") {
      return NextResponse.json({ error: lockedMessage(lockMs) }, { status: 429 });
    }

    if (body.action === "setup") {
      const currentParent = await getAuthenticatedParent();
      if (currentParent?.role !== "owner" && !isFirstRunSetupOpen()) {
        recordLoginFailure(PIN_SCOPE, PIN_ACCOUNT, ip);
        return NextResponse.json(
          { error: "الإعداد الأولي غير متاح. سجّل الدخول بحساب المالك (Google) أولاً لتغيير الرقم السري." },
          { status: 403 }
        );
      }

      const newPin = String(body.newPin || body.pin || "").trim();
      if (!/^\d{4,10}$/.test(newPin)) {
        return NextResponse.json(
          { error: "يجب أن يتكون الرقم السري من 4 إلى 10 أرقام" },
          { status: 400 }
        );
      }

      const { salt, hash } = hashPin(newPin);
      setSetting("parent_pin_salt", salt);
      setSetting("parent_pin_hash", hash);
      setSetting("pin_configured", "1");

      if (body.childName?.trim()) {
        setSetting("child_name", body.childName.trim());
      }
      if (body.geminiApiKey?.trim()) {
        setSetting("gemini_api_key", body.geminiApiKey.trim());
      }

      const res = NextResponse.json({ ok: true, authenticated: true });
      attachParentSessionCookie(res, "parent-owner");
      return res;
    }

    if (body.action === "change_pin") {
      const { parent: owner, error } = await requireOwnerSession();
      if (error || !owner) return error!;

      const newPin = String(body.newPin || "").trim();
      if (!/^\d{4,10}$/.test(newPin)) {
        return NextResponse.json(
          { error: "يجب أن يتكون الرقم السري من 4 إلى 10 أرقام" },
          { status: 400 }
        );
      }
      const { salt, hash } = hashPin(newPin);
      setSetting("parent_pin_salt", salt);
      setSetting("parent_pin_hash", hash);
      setSetting("pin_configured", "1");
      // Revoke other owner sessions that may have been opened with the old PIN
      bumpParentSessionVersion("parent-owner");
      const res = NextResponse.json({ ok: true });
      attachParentSessionCookie(res, owner.id);
      return res;
    }

    // Default: login via Owner PIN fallback
    const pin = String(body.pin || "").trim();
    if (!pin || !verifyPin(pin)) {
      recordLoginFailure(PIN_SCOPE, PIN_ACCOUNT, ip);
      return NextResponse.json({ error: "الرقم السري غير صحيح" }, { status: 401 });
    }
    clearLoginFailures(PIN_SCOPE, PIN_ACCOUNT);

    const res = NextResponse.json({ ok: true, authenticated: true });
    attachParentSessionCookie(res, "parent-owner");
    return res;
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
