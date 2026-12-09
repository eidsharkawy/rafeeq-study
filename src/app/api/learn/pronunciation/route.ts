import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { pronunciationDeck, recordPronunciation } from "@/lib/next-ten";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(pronunciationDeck(access.childId!));
}
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as { wordId?: string; target?: string; heard?: string };
  return NextResponse.json(recordPronunciation(access.childId!, {
    wordId: String(body.wordId || ""), target: String(body.target || ""), heard: String(body.heard || ""),
  }));
}
