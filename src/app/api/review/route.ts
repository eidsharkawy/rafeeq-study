import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getDueWords, getRecentMistakes, getReviewSummary } from "@/lib/db";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const { searchParams } = new URL(request.url);
  const limit = Math.min(50, Math.max(5, Number(searchParams.get("limit")) || 20));

  return NextResponse.json({
    due: getDueWords(childId, limit),
    summary: getReviewSummary(childId),
    recentMistakes: searchParams.get("mistakes") === "1" ? getRecentMistakes(childId) : undefined,
  });
}
