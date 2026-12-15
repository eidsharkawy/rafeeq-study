import { NextResponse } from "next/server";
import { getAuthenticatedParent, requireParentSession } from "@/lib/auth";
import { getSetting, setSetting } from "@/lib/db";
import { getMaskedApiKeys, parseApiKeys } from "@/lib/gemini";

export async function GET() {
  const parent = await getAuthenticatedParent();
  if (parent?.role === "teacher") {
    return NextResponse.json({ error: "حساب المدرس مالوش صلاحية ولي أمر" }, { status: 403 });
  }
  const isOwner = parent?.role === "owner";
  const { count, maskedKeys, maskedKey } = getMaskedApiKeys();

  return NextResponse.json({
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
    ttsAccent: getSetting("tts_accent") === "en-GB" ? "en-GB" : "en-US",
    soundEnabled: getSetting("sound_enabled") !== "0",
    battleEnabled: getSetting("battle_enabled") !== "0",
    hasGeminiKey: count > 0,
    maskedKey: isOwner ? maskedKey : "",
    geminiKeysCount: isOwner ? count : 0,
    maskedKeys: isOwner ? maskedKeys : [],
    pinConfigured: getSetting("pin_configured") === "1",
  });
}

export async function PATCH(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;

  try {
    const body = (await request.json()) as {
      childName?: string;
      geminiApiKey?: string;
      geminiApiKeys?: string;
      keysMode?: "append" | "replace" | "clear";
      geminiModel?: string;
      geminiExtractModel?: string;
      geminiSmartModel?: string;
      ttsAccent?: "en-US" | "en-GB";
      soundEnabled?: boolean;
      battleEnabled?: boolean;
    };

    const touchesAdminAiSettings = Boolean(
      body.geminiApiKey !== undefined ||
        body.geminiApiKeys !== undefined ||
        body.keysMode !== undefined ||
        body.geminiModel !== undefined ||
        body.geminiExtractModel !== undefined ||
        body.geminiSmartModel !== undefined
    );

    if (touchesAdminAiSettings && parent.role !== "owner") {
      return NextResponse.json(
        { error: "إعدادات ومفاتيح الذكاء الاصطناعي متاحة لمالك النظام فقط" },
        { status: 403 }
      );
    }

    if (parent.role === "owner" && typeof body.childName === "string" && body.childName.trim()) {
      setSetting("child_name", body.childName.trim());
    }

    if (parent.role === "owner") {
      if (body.keysMode === "clear") {
        setSetting("gemini_api_keys", "");
        setSetting("gemini_api_key", "");
      } else {
        const incomingRaw =
          typeof body.geminiApiKeys === "string" && body.geminiApiKeys.trim()
            ? body.geminiApiKeys
            : typeof body.geminiApiKey === "string" && body.geminiApiKey.trim()
              ? body.geminiApiKey
              : "";

        if (incomingRaw) {
          const parsedIncoming = parseApiKeys(incomingRaw);
          if (body.keysMode === "replace") {
            setSetting("gemini_api_keys", parsedIncoming.join(","));
            setSetting("gemini_api_key", "");
          } else {
            const existingDb = parseApiKeys(getSetting("gemini_api_keys"));
            const legacyDb = parseApiKeys(getSetting("gemini_api_key"));
            const merged = Array.from(new Set([...existingDb, ...legacyDb, ...parsedIncoming]));
            setSetting("gemini_api_keys", merged.join(","));
            setSetting("gemini_api_key", "");
          }
        }
      }

      if (typeof body.geminiModel === "string" && body.geminiModel.trim()) {
        setSetting("gemini_model", body.geminiModel.trim());
      }
      if (typeof body.geminiExtractModel === "string" && body.geminiExtractModel.trim()) {
        setSetting("gemini_extract_model", body.geminiExtractModel.trim());
        setSetting("gemini_model", body.geminiExtractModel.trim());
      }
      if (typeof body.geminiSmartModel === "string" && body.geminiSmartModel.trim()) {
        setSetting("gemini_smart_model", body.geminiSmartModel.trim());
      }
    }

    if (body.ttsAccent === "en-US" || body.ttsAccent === "en-GB") {
      setSetting("tts_accent", body.ttsAccent);
    }
    if (typeof body.soundEnabled === "boolean") {
      setSetting("sound_enabled", body.soundEnabled ? "1" : "0");
    }
    if (typeof body.battleEnabled === "boolean") {
      setSetting("battle_enabled", body.battleEnabled ? "1" : "0");
    }

    return NextResponse.json(
      parent.role === "owner" ? { ok: true, ...getMaskedApiKeys() } : { ok: true }
    );
  } catch {
    return NextResponse.json({ error: "تعذر تحديث الإعدادات" }, { status: 400 });
  }
}
