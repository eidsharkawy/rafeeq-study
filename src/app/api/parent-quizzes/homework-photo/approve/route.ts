import { NextResponse } from "next/server";
import { approvedCustomQuestions } from "@/lib/homework-photo-questions";
import { createParentQuiz } from "@/lib/parent-quizzes";
import { requireQuizParent } from "@/lib/parent-quizzes-access";

export const dynamic = "force-dynamic";

/**
 * Phase 6, step 2: the parent approved specific proposed questions on the
 * review screen. Only questions carrying an explicit `approved: true` are
 * accepted (see approvedCustomQuestions) — proposals that were not approved
 * are simply not sent, and if one slips through the whole request is
 * rejected. Approved questions become a normal parent quiz (custom
 * questions), so the child solves them through the existing quiz flow.
 * Child ownership and subject validity are enforced inside createParentQuiz.
 */
export async function POST(request: Request) {
  const { parent, error } = await requireQuizParent();
  if (error || !parent) return error!;
  try {
    const b = (await request.json()) as Record<string, unknown>;
    const gate = approvedCustomQuestions(b.questions);
    if ("error" in gate) return NextResponse.json({ error: gate.error }, { status: 400 });
    const result = createParentQuiz(parent, {
      title: String(b.title || "").trim() || "أسئلة من صورة الواجب",
      subjectId: String(b.subject_id || ""),
      unitIds: [],
      bankCount: 0,
      custom: gate.custom,
      dueDate: typeof b.due_date === "string" && b.due_date ? b.due_date : null,
      timeLimitMin:
        b.time_limit_min === null || b.time_limit_min === undefined || b.time_limit_min === ""
          ? null
          : Number(b.time_limit_min),
      childIds: Array.isArray(b.child_ids) ? b.child_ids.map(String).slice(0, 20) : [],
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ...result, approved: gate.custom.length }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
