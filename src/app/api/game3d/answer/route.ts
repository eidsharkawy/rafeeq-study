import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { awardGame3dXp, isAnswerCorrect } from "@/lib/game3d";
import { getGamificationSummary } from "@/lib/gamification";
import { childCanSeeItem, recordItemReview } from "@/lib/learning";

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error || !access.childId) {
    return (
      error ??
      NextResponse.json(
        { error: "يجب تسجيل دخول الطالب أولاً", loginRequired: true },
        { status: 401 }
      )
    );
  }

  let body: { questionId?: unknown; choice?: unknown };
  try {
    body = (await request.json()) as { questionId?: unknown; choice?: unknown };
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }

  const questionId =
    typeof body.questionId === "string" ? body.questionId.trim() : "";
  const choice = typeof body.choice === "string" ? body.choice : "";

  if (!questionId || !choice.trim()) {
    return NextResponse.json(
      { error: "بيانات الإجابة غير مكتملة" },
      { status: 400 }
    );
  }

  const childId = access.childId;
  if (!childCanSeeItem(childId, "question", questionId)) {
    return NextResponse.json(
      { error: "غير مصرح بالوصول لهذا السؤال" },
      { status: 403 }
    );
  }

  const row = getDb()
    .prepare(
      "SELECT id, correct_answer, explanation_ar FROM questions WHERE id = ?"
    )
    .get(questionId) as
    | { id: string; correct_answer: string; explanation_ar: string }
    | undefined;

  if (!row) {
    return NextResponse.json({ error: "السؤال غير موجود" }, { status: 404 });
  }

  const correct = isAnswerCorrect(choice, row.correct_answer);
  recordItemReview(childId, "question", row.id, correct, "game3d");
  const xpEarned = awardGame3dXp(childId, row.id, correct);
  const summary = getGamificationSummary(childId);

  return NextResponse.json({
    correct,
    correctAnswer: row.correct_answer,
    explanation: row.explanation_ar || "",
    xpEarned,
    xpTotal: summary.xpTotal,
    xpToday: summary.xpToday,
  });
}
