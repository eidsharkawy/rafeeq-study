import { NextResponse } from "next/server";
import { requireFolderAccess } from "@/lib/auth";
import { getSummaryAudioInfo } from "@/lib/summary-audio";
import { heartbeatListenSession, startListenSession } from "@/lib/summary-audio-listen";

export const runtime = "nodejs";

/**
 * Listening XP for the spoken lesson summary. The player opens a session
 * on play and heartbeats the real playhead position while playing; the
 * server credits only wall-clock-plausible covered intervals and grants
 * XP proportionally (per-lesson + daily caps in summary-audio-listen).
 * The child is always the session's child — never a client-supplied id.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const { access, error } = await requireFolderAccess(id, request);
  if (error) return error;
  if (!access.childId) {
    return NextResponse.json({ error: "يجب تسجيل دخول الطالب أولاً" }, { status: 401 });
  }
  if (getSummaryAudioInfo(id).state !== "ready") {
    return NextResponse.json({ error: "الصوت لسه بيتجهّز" }, { status: 409 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const positionSec = Number(body.positionSec) || 0;

  if (body.action === "start") {
    const progress = startListenSession(access.childId, id, {
      positionSec,
      durationSec: Number(body.durationSec) || 0,
    });
    if (!progress) return NextResponse.json({ error: "تعذر بدء تتبع السماع" }, { status: 409 });
    return NextResponse.json(progress);
  }

  if (body.action === "heartbeat" || body.action === "finish") {
    const progress = heartbeatListenSession(access.childId, id, {
      sessionId: String(body.sessionId || ""),
      positionSec,
      rate: Number(body.rate) || 1,
      muted: Boolean(body.muted),
      volume: body.volume === undefined ? 1 : Number(body.volume),
    });
    if (!progress) return NextResponse.json({ error: "جلسة السماع انتهت", expired: true }, { status: 409 });
    return NextResponse.json(progress);
  }

  return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
}
