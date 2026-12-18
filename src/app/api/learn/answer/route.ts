import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { recordItemReview } from "@/lib/learning";
import { gradeQuestionForChild } from "@/lib/server-grading";

/**
 * Quiz answers feed the spaced-repetition queue: a wrong answer shows up in
 * "مراجعة اليوم". Grading is SERVER-SIDE (Wonder audit A3): the client
 * submits the chosen answer text, never a `correct` flag, and learns the
 * correct answer + explanation only in this response, after answering.
 */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  try {
    const body = (await request.json()) as { id?: string; answer?: string };
    const id = String(body.id || "");
    const answer = typeof body.answer === "string" ? body.answer : "";
    if (!id || !answer.trim()) {
      return NextResponse.json({ error: "بيانات الإجابة غير مكتملة" }, { status: 400 });
    }
    const graded = gradeQuestionForChild(childId, id, answer);
    if (!graded) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    if (graded.isRealQuestion) {
      recordItemReview(childId, "question", id, graded.correct, "quiz");
    }
    return NextResponse.json({
      ok: true,
      correct: graded.correct,
      correct_answer: graded.correctAnswer,
      explanation_ar: graded.explanationAr,
    });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
