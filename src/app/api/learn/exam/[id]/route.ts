import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { checkMockExamAnswer, getMockExam, saveMockExamAnswers, submitMockExam } from "@/lib/learning";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const { id } = await context.params;
  const exam = getMockExam(access.childId!, id);
  if (!exam) return NextResponse.json({ error: "الامتحان مش موجود" }, { status: 404 });
  return NextResponse.json({ exam });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const { id } = await context.params;
  try {
    const body = (await request.json()) as { action?: string; questionId?: string; answer?: string; answers?: unknown };
    if (body.action === "save") {
      const r = saveMockExamAnswers(access.childId!, id, body.answers);
      if ("error" in r) return NextResponse.json({ error: r.error }, { status: 404 });
      return NextResponse.json(r);
    }
    if (body.action === "check") {
      const r = checkMockExamAnswer(access.childId!, id, String(body.questionId || ""), String(body.answer || ""));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    const result = submitMockExam(access.childId!, id, body.answers);
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 404 });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
