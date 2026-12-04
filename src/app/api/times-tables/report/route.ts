import { NextResponse } from "next/server";
import { requireParentOwnsChild } from "@/lib/auth";
import { getChildById } from "@/lib/db";
import { isTimesTablesGrade } from "@/lib/grades";
import { getTimesReport } from "@/lib/times-tables";

export const runtime = "nodejs";

/** Parent view: which tables a child mastered and which facts they miss most. */
export async function GET(request: Request) {
  const childId = new URL(request.url).searchParams.get("childId") || "";
  const { error } = await requireParentOwnsChild(childId);
  if (error) return error;
  const child = getChildById(childId);
  if (!child || !isTimesTablesGrade(child.grade_level)) {
    return NextResponse.json({ eligible: false });
  }
  return NextResponse.json({ eligible: true, report: getTimesReport(childId) });
}
