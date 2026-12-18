import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { buildDailyReview, buildExamReview, childCanSeeItem, getDailyReviewSummary, recordDailyAnswer, type ReviewItem } from "@/lib/learning";
import { gradeReviewAnswer } from "@/lib/server-grading";
import { sessionXpStatus } from "@/lib/gamification";

/**
 * Today's mixed spaced-repetition session (words, times facts, cards, questions).
 * ?exam=<id> = that exam's wrong answers.
 *
 * Server grading (Wonder audit A3 phase 3ب): question items never carry
 * correct_answer/explanation to the client, and a POST verdict is computed
 * here from the submitted answer — the client never says "correct".
 * Word meaning / card back stay in the payload: they are the study content
 * itself (the same text flashcards show), and the card kind is a deliberate
 * self-rating ("كنت عارفها") that no server can recompute.
 */
function stripItem(item: ReviewItem): ReviewItem {
  if (item.kind === "question") return { ...item, correct_answer: "", explanation_ar: "" };
  if (item.kind === "times") return { ...item, correct_answer: 0 };
  return item;
}

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const { searchParams } = new URL(request.url);
  const examId = searchParams.get("exam");
  if (searchParams.get("summary") === "1") return NextResponse.json({ summary: getDailyReviewSummary(childId) });
  const items = examId ? buildExamReview(childId, examId) : buildDailyReview(childId);
  return NextResponse.json({ items: items.map(stripItem), summary: getDailyReviewSummary(childId), source: examId ? "exam" : "daily", sessionXp: sessionXpStatus(childId) });
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  try {
    const body = (await request.json()) as { type?: string; id?: string; correct?: boolean; answer?: unknown };
    const type =
      body.type === "word" || body.type === "card" || body.type === "question" || body.type === "times"
        ? body.type
        : null;
    const id = String(body.id || "");
    if (!type || !id) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    if (type !== "times" && !childCanSeeItem(childId, type, id)) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
    let correct: boolean;
    let correctAnswer = "";
    let explanationAr = "";
    if (type === "card") {
      // Self-rated flashcard recall: the student flips the card and rates
      // themselves; there is no submitted answer to grade against.
      correct = Boolean(body.correct);
    } else {
      if (typeof body.answer !== "string") {
        return NextResponse.json({ error: "لازم تبعت الإجابة نفسها، مش النتيجة" }, { status: 400 });
      }
      const graded = gradeReviewAnswer(childId, type, id, body.answer);
      if (!graded) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
      correct = graded.correct;
      correctAnswer = graded.correctAnswer;
      explanationAr = graded.explanationAr;
    }
    if (!recordDailyAnswer(childId, type, id, correct)) {
      return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    }
    return NextResponse.json({ ok: true, correct, correct_answer: correctAnswer, explanation_ar: explanationAr });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
