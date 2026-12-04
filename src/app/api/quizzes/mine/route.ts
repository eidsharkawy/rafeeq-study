import { NextResponse } from "next/server";
import { listChildQuizzes } from "@/lib/parent-quizzes";
import { requireQuizChild } from "@/lib/parent-quizzes-access";

export const dynamic = "force-dynamic";

/** The signed-in child's quizzes from their parent. A parent browsing as a child gets an empty list. */
export async function GET(request: Request) {
  const { childId, access, error } = await requireQuizChild(request, { solve: false });
  if (error) return error;
  if (!access.isStudent) return NextResponse.json({ pending: [], done: [], pendingCount: 0 });
  return NextResponse.json(listChildQuizzes(childId!));
}
