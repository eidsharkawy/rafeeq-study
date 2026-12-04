import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { childMayAccessOwner, getChildOwnerParentId, getParentById, getWordOwnerChildId, getWordText } from "@/lib/db";
import { GeminiQuotaError, getConfiguredApiKeys, scorePronunciation } from "@/lib/gemini";
import { reserveAiCall } from "@/lib/quotas";
import { allowRequest } from "@/lib/rate-limit";

const MAX_AUDIO_BYTES = 1024 * 1024; // ~1MB is far more than a 4s word recording
const ALLOWED_TYPES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/aac"];

/**
 * Gemini fallback for pronunciation scoring (only used when the browser has no SpeechRecognition).
 * Body: raw audio bytes. Query: wordId. The audio stays in memory and is dropped after scoring.
 */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;

  const wordId = new URL(request.url).searchParams.get("wordId") || "";
  const ownerChild = wordId ? getWordOwnerChildId(wordId) : null;
  if (!ownerChild) return NextResponse.json({ error: "الكلمة غير موجودة" }, { status: 404 });
  if (!childMayAccessOwner(ownerChild, access.childId)) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });

  if (getConfiguredApiKeys().length === 0) {
    return NextResponse.json({ error: "تقييم النطق غير متاح على هذا الجهاز" }, { status: 503 });
  }
  if (!allowRequest(`pron:${access.childId}`, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "استنى شوية وجرب تاني" }, { status: 429 });
  }

  const mimeType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_TYPES.includes(mimeType)) {
    return NextResponse.json({ error: "صيغة الصوت غير مدعومة" }, { status: 415 });
  }
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "التسجيل طويل جداً" }, { status: 413 });
  }

  let audio: Buffer;
  try {
    const ab = await request.arrayBuffer();
    if (ab.byteLength === 0 || ab.byteLength > MAX_AUDIO_BYTES) {
      return NextResponse.json({ error: "التسجيل غير صالح" }, { status: 413 });
    }
    audio = Buffer.from(ab);
  } catch {
    return NextResponse.json({ error: "تعذر قراءة التسجيل" }, { status: 400 });
  }

  const parentId = getChildOwnerParentId(access.childId!);
  const parent = parentId ? getParentById(parentId) : null;
  if (!parent) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  const quotaErr = reserveAiCall(parent);
  if (quotaErr) return NextResponse.json({ error: quotaErr }, { status: 429 });

  const targetWord = getWordText(wordId);
  if (!targetWord) return NextResponse.json({ error: "الكلمة غير موجودة" }, { status: 404 });

  try {
    const result = await scorePronunciation({
      targetWord,
      audioBase64: audio.toString("base64"),
      mimeType,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof GeminiQuotaError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    return NextResponse.json({ error: "تعذر تقييم النطق الآن" }, { status: 502 });
  } finally {
    audio.fill(0);
  }
}
