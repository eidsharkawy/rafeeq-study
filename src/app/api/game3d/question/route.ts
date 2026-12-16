import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getQuestionsByFolder } from "@/lib/db";
import {
  gameSubjectsForChild,
  pickGameQuestion,
  shuffleOptions,
  toPublicQuestion,
} from "@/lib/game3d";

const NO_QUESTIONS_ERROR = "لا توجد أسئلة متاحة في هذه المادة بعد";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error || !access.childId) {
    return (
      error ??
      NextResponse.json(
        { error: "يجب تسجيل دخول الطالب أولاً", loginRequired: true },
        { status: 401 }
      )
    );
  }

  const subjects = gameSubjectsForChild(access.childId);
  const url = new URL(request.url);
  const requestedFolderId = url.searchParams.get("folderId")?.trim() || "";

  if (requestedFolderId) {
    const subject = subjects.find((s) => s.id === requestedFolderId);
    if (!subject) {
      return NextResponse.json(
        { error: "غير مصرح بالوصول لهذه المادة" },
        { status: 403 }
      );
    }

    const questions = getQuestionsByFolder(subject.id, true);
    const picked = pickGameQuestion(questions);
    if (!picked) {
      return NextResponse.json({ error: NO_QUESTIONS_ERROR }, { status: 404 });
    }

    const options =
      picked.question_type === "mcq"
        ? shuffleOptions(picked.options)
        : picked.options;

    return NextResponse.json({
      question: toPublicQuestion({ ...picked, options }),
      subject,
    });
  }

  for (const subject of subjects) {
    const questions = getQuestionsByFolder(subject.id, true);
    const picked = pickGameQuestion(questions);
    if (picked) {
      const options =
        picked.question_type === "mcq"
          ? shuffleOptions(picked.options)
          : picked.options;

      return NextResponse.json({
        question: toPublicQuestion({ ...picked, options }),
        subject,
      });
    }
  }

  return NextResponse.json({ error: NO_QUESTIONS_ERROR }, { status: 404 });
}
