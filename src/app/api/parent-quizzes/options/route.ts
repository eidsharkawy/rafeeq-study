import { NextResponse } from "next/server";
import { requireParentOwnsChild } from "@/lib/auth";
import { getQuizOptions } from "@/lib/parent-quizzes";
import { requireQuizParent } from "@/lib/parent-quizzes-access";

export const dynamic = "force-dynamic";

/** Subjects and lessons (with question counts) in the library of one of the parent's children. */
export async function GET(request: Request) {
  const gate = await requireQuizParent();
  if (gate.error) return gate.error;
  const childId = new URL(request.url).searchParams.get("childId") || "";
  const { error } = await requireParentOwnsChild(childId);
  if (error) return error;
  return NextResponse.json({ subjects: getQuizOptions(childId) });
}
