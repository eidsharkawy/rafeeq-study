import { NextResponse } from "next/server";
import { archiveParentQuiz, getParentQuizDetail } from "@/lib/parent-quizzes";
import { requireQuizParent } from "@/lib/parent-quizzes-access";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { parent, error } = await requireQuizParent();
  if (error || !parent) return error!;
  const { id } = await context.params;
  const quiz = getParentQuizDetail(parent.id, id);
  if (!quiz) return NextResponse.json({ error: "الاختبار غير موجود" }, { status: 404 });
  return NextResponse.json({ quiz });
}

/** Hide a quiz from the list and from the children. Nothing is deleted. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { parent, error } = await requireQuizParent();
  if (error || !parent) return error!;
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { action?: string };
  if (body.action !== "archive") return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  if (!archiveParentQuiz(parent.id, id)) return NextResponse.json({ error: "الاختبار غير موجود" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
