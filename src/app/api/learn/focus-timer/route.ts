import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { completeFocusSession, getFocusStats, startFocusSession } from "@/lib/eight-ideas";
import { isFocusMinutes } from "@/lib/eight-ideas-core";

export const dynamic = "force-dynamic";

/** مؤقت التركيز: GET إحصائيات، POST {action:start,minutes} / {action:complete,sessionId}. */
export async function GET() {
  const { access, error } = await requireChildAccess();
  if (error) return error;
  return NextResponse.json(getFocusStats(access.childId!));
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action === "start") {
    if (!isFocusMinutes(body.minutes)) {
      return NextResponse.json({ error: "اختار 15 أو 25 دقيقة" }, { status: 400 });
    }
    return NextResponse.json({ ok: true, session: startFocusSession(childId, body.minutes) });
  }
  if (body.action === "complete") {
    const result = completeFocusSession(childId, String(body.sessionId || ""));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true, xp: result.xp, stats: getFocusStats(childId) });
  }
  return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
}
