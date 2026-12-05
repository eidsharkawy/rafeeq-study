import { NextResponse } from "next/server";
import { getAllChildren, getDb } from "@/lib/db";
import {
  createParentQuiz,
  listParentQuizzes,
  parentQuizzesFlagSource,
  type CreateQuizInput,
} from "@/lib/parent-quizzes";
import { requireQuizParent } from "@/lib/parent-quizzes-access";

export const dynamic = "force-dynamic";

export async function GET() {
  const { parent, error } = await requireQuizParent();
  if (error || !parent) return error!;
  const children = getAllChildren(parent.id).map((c) => ({
    id: c.id,
    name: c.name,
    avatar: c.avatar,
    grade_level: c.grade_level,
    library_id: c.library_id || "",
  }));
  return NextResponse.json({
    quizzes: listParentQuizzes(parent.id),
    children,
    isOwner: parent.role === "owner",
    // only the owner sees how the flag is set
    flag: parent.role === "owner" ? parentQuizzesFlagSource() : undefined,
  });
}

export async function POST(request: Request) {
  const { parent, error } = await requireQuizParent();
  if (error || !parent) return error!;
  try {
    const b = (await request.json()) as Record<string, unknown>;
    const subjectId = String(b.subject_id || "");
    let title = String(b.title || "").trim();
    if (!title) {
      const subjectRow = subjectId
        ? (getDb()
            .prepare("SELECT name FROM folders WHERE id = ? AND kind = 'subject'")
            .get(subjectId) as { name?: string } | undefined)
        : undefined;
      const subjectName = subjectRow?.name?.trim();
      title = subjectName ? `اختبار ${subjectName}`.slice(0, 120) : "اختبار";
    }
    const input: CreateQuizInput = {
      title,
      subjectId,
      unitIds: Array.isArray(b.unit_ids) ? b.unit_ids.map(String).slice(0, 80) : [],
      bankCount: Number(b.bank_count) || 0,
      custom: Array.isArray(b.custom)
        ? (b.custom as Array<Record<string, unknown>>).slice(0, 30).map((c) => ({
            prompt: String(c.prompt || ""),
            options: Array.isArray(c.options) ? c.options.map(String).slice(0, 8) : [],
            correct: Number(c.correct),
            explanation: typeof c.explanation === "string" ? c.explanation : "",
          }))
        : [],
      dueDate: typeof b.due_date === "string" && b.due_date ? b.due_date : null,
      timeLimitMin: b.time_limit_min === null || b.time_limit_min === undefined || b.time_limit_min === "" ? null : Number(b.time_limit_min),
      childIds: Array.isArray(b.child_ids) ? b.child_ids.map(String).slice(0, 20) : [],
    };
    const result = createParentQuiz(parent, input);
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result, { status: 201 });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
