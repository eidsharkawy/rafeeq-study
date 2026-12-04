import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { finishDailyReview } from "@/lib/learning";

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  try {
    const body = (await request.json()) as { score?: number; total?: number; duration_sec?: number };
    const total = Math.min(60, Math.max(0, Math.round(Number(body.total) || 0)));
    const score = Math.min(total, Math.max(0, Math.round(Number(body.score) || 0)));
    const duration = Math.min(3600, Math.max(0, Math.round(Number(body.duration_sec) || 0)));
    return NextResponse.json(finishDailyReview(access.childId!, score, total, duration));
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
