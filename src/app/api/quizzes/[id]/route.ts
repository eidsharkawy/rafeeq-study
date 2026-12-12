import { NextResponse } from "next/server";
import { checkChildQuizAnswer, getChildAssignment, retakeChildAssignment, saveChildAnswers, startChildAssignment, submitChildAssignment } from "@/lib/parent-quizzes";
import { requireQuizChild } from "@/lib/parent-quizzes-access";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { childId, access, error } = await requireQuizChild(request, { solve: false });
  if (error) return error;
  if (!access.isStudent) return NextResponse.json({ error: "افتح الاختبار من حساب الطالب" }, { status: 403 });
  const { id } = await context.params;
  const assignment = getChildAssignment(childId!, id);
  if (!assignment) return NextResponse.json({ error: "الاختبار مش موجود" }, { status: 404 });
  return NextResponse.json({ assignment });
}

/** action: "start" | "save" (answers so far) | "submit" (final answers, graded now). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { childId, error } = await requireQuizChild(request, { solve: true });
  if (error) return error;
  const { id } = await context.params;
  try {
    const body = (await request.json()) as { action?: string; questionId?: string; answer?: string; answers?: unknown };
    if (body.action === "start") {
      const r = startChildAssignment(childId!, id);
      if ("error" in r) return NextResponse.json({ error: r.error }, { status: 404 });
      return NextResponse.json(r);
    }
    if (body.action === "retake") {
      const r = retakeChildAssignment(childId!, id);
      if ("error" in r) return NextResponse.json({ error: r.error }, { status: 404 });
      return NextResponse.json(r);
    }
    if (body.action === "save") {
      const r = saveChildAnswers(childId!, id, body.answers);
      if ("error" in r) return NextResponse.json({ error: r.error }, { status: 404 });
      return NextResponse.json(r);
    }
    if (body.action === "check") {
      const r = checkChildQuizAnswer(childId!, id, String(body.questionId || ""), String(body.answer || ""));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    if (body.action === "submit") {
      const r = submitChildAssignment(childId!, id, body.answers);
      if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.error === "ابدأ الاختبار الأول" ? 409 : 404 });
      return NextResponse.json(r);
    }
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
