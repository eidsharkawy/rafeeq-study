import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { answerDictation, getDictationDeck, peekDictation } from "@/lib/dictation";
import { parseDictationLang } from "@/lib/dictation-core";

export const dynamic = "force-dynamic";

/**
 * إملاء صوتي عربي وإنجليزي من كلمات الطفل نفسه.
 * GET ?lang=en|ar|mixed → deck; GET ?peek=1 → counts for the card.
 * POST {wordId, lang, typed} → server-checked answer + progress.
 */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const url = new URL(request.url);
  if (url.searchParams.get("peek")) {
    return NextResponse.json(peekDictation(access.childId!));
  }
  const lang = parseDictationLang(url.searchParams.get("lang"));
  return NextResponse.json(getDictationDeck(access.childId!, lang));
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as {
    wordId?: string;
    lang?: string;
    typed?: string;
  };
  const result = answerDictation(access.childId!, {
    wordId: String(body.wordId || ""),
    lang: body.lang === "ar" ? "ar" : "en",
    typed: String(body.typed || ""),
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
