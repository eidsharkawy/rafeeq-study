import { NextResponse } from "next/server";
import { requireParentOwnsChild, requireParentSession } from "@/lib/auth";
import { listMockExams, listParentMockExams } from "@/lib/learning";

export const dynamic = "force-dynamic";

/**
 * Recent mock exams (امتحانات المحاكاة) for the parent dashboard.
 * GET: every child of the signed-in parent, grouped, newest first.
 * GET ?childId=: only that child — and only if the parent owns them.
 */
export async function GET(request: Request) {
  const childId = new URL(request.url).searchParams.get("childId") || "";
  if (childId) {
    const { parent, error } = await requireParentOwnsChild(childId);
    if (error || !parent) return error!;
    return NextResponse.json({ exams: listMockExams(childId, 10) });
  }
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  return NextResponse.json({ children: listParentMockExams(parent.id, 5) });
}
