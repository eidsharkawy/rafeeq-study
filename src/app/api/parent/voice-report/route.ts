import { NextResponse } from "next/server";
import { requireParentOwnsChild } from "@/lib/auth";
import { allowRequest, getClientIp } from "@/lib/rate-limit";
import { getOrCreateVoiceReport } from "@/lib/voice-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Voice parent report (تقرير صوتي لولي الأمر), on-demand only.
 * POST { childId, week? } -> { script, audioUrl, cached, provider, weekLabel }
 * Parent session + ownership of that exact child are required; the script and
 * audio never leak to anonymous or other-parent requests. Generation is
 * cached by child+week+script hash, so replays do not regenerate.
 */
export async function POST(request: Request) {
  let body: { childId?: unknown; week?: unknown };
  try {
    body = (await request.json()) as { childId?: unknown; week?: unknown };
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const childId = typeof body.childId === "string" ? body.childId.trim() : "";
  const week = typeof body.week === "string" ? body.week : null;
  if (!childId) return NextResponse.json({ error: "اختر الطفل أولاً" }, { status: 400 });

  const { parent, error } = await requireParentOwnsChild(childId);
  if (error || !parent) return error!;

  if (
    !allowRequest(`voice-report:ip:${getClientIp(request)}`, 30, 60 * 60 * 1000) ||
    !allowRequest(`voice-report:parent:${parent.id}`, 30, 60 * 60 * 1000)
  ) {
    return NextResponse.json({ error: "طلبات كثيرة، انتظر قليلاً وحاول تاني" }, { status: 429 });
  }

  const result = await getOrCreateVoiceReport(childId, week);
  if (!result) {
    return NextResponse.json(
      { error: "تعذر توليد الصوت دلوقتي، خدمة النطق مش متاحة. حاول تاني بعد شوية." },
      { status: 503 }
    );
  }
  return NextResponse.json({
    childId: result.childId,
    childName: result.childName,
    weekLabel: result.week.label,
    script: result.script,
    audioUrl: `/api/parent/voice-report/audio?key=${result.cacheKey}`,
    cached: result.cached,
    provider: result.provider,
  });
}
