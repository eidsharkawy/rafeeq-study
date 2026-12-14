import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getMistakeNotebook } from "@/lib/eight-ideas";
import { childCanSeeItem, recordItemReview } from "@/lib/learning";
import { isRightAnswer } from "@/lib/learn-shared";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** دفتر الأخطاء: GET القائمة مصنفة بالمادة، POST إجابة سؤال من الدفتر. */
export async function GET() {
  const { access, error } = await requireChildAccess();
  if (error) return error;
  return NextResponse.json(getMistakeNotebook(access.childId!));
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const body = (await request.json().catch(() => ({}))) as { questionId?: string; answer?: string };
  const questionId = String(body.questionId || "");
  if (!questionId || !childCanSeeItem(childId, "question", questionId)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const row = getDb().prepare("SELECT correct_answer FROM questions WHERE id = ?").get(questionId) as
    | { correct_answer: string }
    | undefined;
  if (!row) return NextResponse.json({ error: "السؤال مش موجود" }, { status: 404 });
  const correct = isRightAnswer(String(body.answer || ""), row.correct_answer);
  const recovery = recordItemReview(childId, "question", questionId, correct, "mistakes");
  const notebook = getMistakeNotebook(childId);
  const entry = [...notebook.open, ...notebook.mastered].find((i) => i.question_id === questionId);
  return NextResponse.json({
    ok: true,
    correct,
    correctAnswer: row.correct_answer,
    status: entry?.status || "mastered",
    correctStreak: entry?.correct_streak ?? 2,
    recoveredPoints: recovery.recoveredPoints,
    pendingPoints: recovery.pendingPoints,
    recovery: notebook.recovery,
    openCount: notebook.openCount,
    masteredCount: notebook.masteredCount,
  });
}
