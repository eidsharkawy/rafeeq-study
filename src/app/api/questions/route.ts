import { NextResponse } from "next/server";
import { requireChildAccess, requireFolderAccess } from "@/lib/auth";
import { requireMayAddSources } from "@/lib/source-access";
import { addQuestions, getQuestionsByFolder } from "@/lib/db";
import type { QuestionType } from "@/lib/types";
import { enqueueForVerification } from "@/lib/content-verify";
import { toPublicLearnQuestion } from "@/lib/server-grading";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const folderId = searchParams.get("folderId");
  if (!folderId) {
    return NextResponse.json({ questions: [] });
  }
  const folderCheck = await requireFolderAccess(folderId, request);
  if (folderCheck.error) return folderCheck.error;

  const questions = getQuestionsByFolder(folderId, true);
  // Students never receive correct answers before answering (audit A3);
  // parents keep the full rows for their management/AI tools.
  return NextResponse.json({
    questions: access.isParent ? questions : questions.map(toPublicLearnQuestion),
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      folder_id?: string;
      questions?: Array<{
        question_type: QuestionType;
        prompt: string;
        options?: string[];
        correct_answer: string;
        explanation_ar?: string;
        difficulty?: number;
        source_page?: number | null;
      }>;
    };

    if (!body.folder_id || !Array.isArray(body.questions) || body.questions.length === 0) {
      return NextResponse.json({ error: "بيانات الأسئلة غير مكتملة" }, { status: 400 });
    }
    const { error } = await requireMayAddSources(body.folder_id, request);
    if (error) return error;

    const questions = addQuestions(body.folder_id, body.questions);
    enqueueForVerification("questions", questions.map((q) => q.id));
    return NextResponse.json({ questions, count: questions.length }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "تعذر إضافة الأسئلة" }, { status: 400 });
  }
}
