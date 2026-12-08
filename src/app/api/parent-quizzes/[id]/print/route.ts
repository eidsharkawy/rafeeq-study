import { NextResponse } from "next/server";
import { getParentQuizPrint } from "@/lib/parent-quizzes";
import { requireQuizParent } from "@/lib/parent-quizzes-access";

export const dynamic = "force-dynamic";

/** Printable paper version (questions + answer key). Parent who owns the quiz only. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { parent, error } = await requireQuizParent();
  if (error || !parent) return error!;
  const { id } = await context.params;
  const quiz = getParentQuizPrint(parent.id, id);
  if (!quiz) return NextResponse.json({ error: "الاختبار غير موجود" }, { status: 404 });
  return NextResponse.json({ quiz });
}
