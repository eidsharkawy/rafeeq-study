import { NextResponse } from "next/server";
import { listSubjectLessons } from "@/lib/study-plan";
import { requirePlanParentOfChild } from "@/lib/study-plan-access";

export const dynamic = "force-dynamic";

/** The ordered lessons of one subject, with where each sits in the plan (for swap / add). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const childId = url.searchParams.get("childId") || "";
  const { parent, error } = await requirePlanParentOfChild(childId);
  if (error || !parent) return error!;
  const out = listSubjectLessons(childId, url.searchParams.get("subjectId") || "");
  if (!out) return NextResponse.json({ error: "المادة غير موجودة" }, { status: 404 });
  return NextResponse.json(out);
}
