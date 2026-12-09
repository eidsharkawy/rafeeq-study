import { NextResponse } from "next/server";
import { requireParentOwnsChild, requireParentSession } from "@/lib/auth";
import {
  getOnePageReportForChild,
  getOnePageReportsForParent,
} from "@/lib/weekly-report-print";

export const dynamic = "force-dynamic";

/**
 * تقرير أسبوعي صفحة واحدة للطباعة/حفظ PDF من المتصفح (idea 8).
 * ?childId=<id> طفل واحد من أولاد ولي الأمر، أو ?childId=all كل أولاده
 * (صفحة لكل طفل). ?week=current|last|YYYY-MM-DD.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const childId = url.searchParams.get("childId") || "";
  const week = url.searchParams.get("week");

  if (childId === "all") {
    const { parent, error } = await requireParentSession();
    if (error || !parent) return error!;
    return NextResponse.json({ reports: getOnePageReportsForParent(parent.id, week) });
  }
  if (!childId) {
    return NextResponse.json({ error: "اختر الطفل أولاً" }, { status: 400 });
  }
  const { parent, error } = await requireParentOwnsChild(childId);
  if (error || !parent) return error!;
  const report = getOnePageReportForChild(parent.id, childId, week);
  if (!report) return NextResponse.json({ error: "التقرير مش متاح" }, { status: 404 });
  return NextResponse.json({ reports: [report] });
}
