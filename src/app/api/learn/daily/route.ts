import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { buildDailyReview, buildExamReview, childCanSeeItem, getDailyReviewSummary, recordDailyAnswer } from "@/lib/learning";
import { sessionXpStatus } from "@/lib/gamification";

/** Today's mixed spaced-repetition session (words, times facts, cards, questions). ?exam=<id> = that exam's wrong answers. */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const { searchParams } = new URL(request.url);
  const examId = searchParams.get("exam");
  if (searchParams.get("summary") === "1") return NextResponse.json({ summary: getDailyReviewSummary(childId) });
  const items = examId ? buildExamReview(childId, examId) : buildDailyReview(childId);
  return NextResponse.json({ items, summary: getDailyReviewSummary(childId), source: examId ? "exam" : "daily", sessionXp: sessionXpStatus(childId) });
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  try {
    const body = (await request.json()) as { type?: string; id?: string; correct?: boolean };
    const type =
      body.type === "word" || body.type === "card" || body.type === "question" || body.type === "times"
        ? body.type
        : null;
    const id = String(body.id || "");
    if (!type || !id) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    if (type !== "times" && !childCanSeeItem(childId, type, id)) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
    if (!recordDailyAnswer(childId, type, id, Boolean(body.correct))) {
      return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
