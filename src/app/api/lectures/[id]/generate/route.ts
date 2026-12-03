import { NextResponse } from "next/server";
import { addQuestions, addStudyCards, getDb } from "@/lib/db";
import { GeminiQuotaError } from "@/lib/gemini";
import { requireLectureAccess } from "@/lib/lecture-access";
import { generateLectureStudyMaterial, lectureFolderContext } from "@/lib/lecture-jobs";
import { getLectureSegments, transcriptToText } from "@/lib/lectures";
import { reserveAiCall } from "@/lib/quotas";
import { getParentById } from "@/lib/db";

export const runtime = "nodejs";

/** Parent: turn the lecture transcript into study cards + quiz questions on its folder. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const r = await requireLectureAccess(id, request);
  if (r.error) return r.error;
  if (!r.access.isParent || !r.access.parentId) {
    return NextResponse.json({ error: "التوليد لولي الأمر فقط" }, { status: 403 });
  }
  if (r.lecture.status !== "done") {
    return NextResponse.json({ error: "استنى لما التفريغ يخلص الأول" }, { status: 409 });
  }
  const parent = getParentById(r.access.parentId);
  if (!parent) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  const limitErr = reserveAiCall(parent);
  if (limitErr) return NextResponse.json({ error: limitErr }, { status: 429 });

  const transcript = transcriptToText(getLectureSegments(id)).slice(0, 150_000);
  if (!transcript.trim()) return NextResponse.json({ error: "التفريغ فاضي" }, { status: 400 });
  const folder = getDb().prepare("SELECT grade_level FROM folders WHERE id = ?").get(r.lecture.folder_id) as
    | { grade_level?: string }
    | undefined;
  try {
    const material = await generateLectureStudyMaterial({
      transcript,
      title: r.lecture.title,
      context: lectureFolderContext(r.lecture),
      gradeLevel: folder?.grade_level || "",
    });
    const cards = addStudyCards(r.lecture.folder_id, material.cards);
    const questions = addQuestions(r.lecture.folder_id, material.questions);
    return NextResponse.json({ cards: cards.length, questions: questions.length });
  } catch (err) {
    const status = err instanceof GeminiQuotaError ? 429 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر التوليد من المحاضرة" },
      { status }
    );
  }
}
