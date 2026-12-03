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
import { getSetting, setSetting } from "@/lib/db";
import { getMaskedApiKeys } from "@/lib/gemini";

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
    hasGeminiKey: count > 0,
    maskedKey: isOwner ? maskedKey : "",
    geminiKeysCount: isOwner ? count : 0,
    maskedKeys: isOwner ? maskedKeys : [],
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: "login" | "logout" | "setup" | "change_pin";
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

    if (body.action === "setup") {
      const pinConfigured = getSetting("pin_configured") === "1";
      const currentParent = await getAuthenticatedParent();
      if (pinConfigured && currentParent?.role !== "owner") {
        return NextResponse.json(
          { error: "الرقم السري مضبوط بالفعل. سجّل الدخول بحساب المالك أولاً لتغييره." },
          { status: 403 }
        );
      }

      const newPin = String(body.newPin || body.pin || "").trim();
      if (!/^\d{4,8}$/.test(newPin)) {
        return NextResponse.json(
          { error: "يجب أن يتكون الرقم السري من 4 إلى 8 أرقام" },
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
      const { error } = await requireOwnerSession();
      if (error) return error;

      const newPin = String(body.newPin || "").trim();
      if (!/^\d{4,8}$/.test(newPin)) {
        return NextResponse.json(
          { error: "يجب أن يتكون الرقم السري من 4 إلى 8 أرقام" },
          { status: 400 }
        );
      }
      const { salt, hash } = hashPin(newPin);
      setSetting("parent_pin_salt", salt);
      setSetting("parent_pin_hash", hash);
      setSetting("pin_configured", "1");
      return NextResponse.json({ ok: true });
    }

    // Default: login via Owner PIN fallback
    const pin = String(body.pin || "").trim();
    if (!pin || !verifyPin(pin)) {
      return NextResponse.json({ error: "الرقم السري غير صحيح" }, { status: 401 });
    }

    const res = NextResponse.json({ ok: true, authenticated: true });
    attachParentSessionCookie(res, "parent-owner");
    return res;
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
