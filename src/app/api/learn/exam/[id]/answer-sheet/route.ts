import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getMockExamAnswerSheet } from "@/lib/mock-exam-answer-sheet";

export const dynamic = "force-dynamic";

/**
 * ورقة إجابة امتحان محاكي خلص: الأسئلة وإجابة الطفل والصح ودرجة كل سؤال
 * والدرجة النهائية والتقدير. الطالب بيشوف ورقته، وولي الأمر يقدر يفتح
 * ورقة ابنه بـ ?childId= (بيتأكد إنه ابنه، غير كده بيرجع لأول طفل عنده).
 * امتحان لسه شغال = 404، عشان الإجابات الصح ما تتسربش قبل التسليم.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const { id } = await context.params;
  const answerSheet = getMockExamAnswerSheet(access.childId!, id);
  if (!answerSheet) return NextResponse.json({ error: "ورقة الإجابة مش موجودة (الامتحان لسه ما خلصش؟)" }, { status: 404 });
  return NextResponse.json({ answerSheet });
}
