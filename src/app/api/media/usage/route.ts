import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { getAiUsageToday } from "@/lib/db";
import { getAiDailyLimit, getMediaUsage } from "@/lib/quotas";

export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;

  const { usedBytes, quotaBytes } = getMediaUsage(parent);
  const isOwner = parent.role === "owner";
  return NextResponse.json({
    usedBytes,
    quotaBytes,
    aiUsedToday: getAiUsageToday(parent.id),
    aiDailyLimit: isOwner ? null : getAiDailyLimit(),
  });
}
