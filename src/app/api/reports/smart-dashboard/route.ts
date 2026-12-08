import { NextResponse } from "next/server";
import { requireParentOwnsChild, requireParentSession } from "@/lib/auth";
import { getAllChildren } from "@/lib/db";
import { getSmartDashboard } from "@/lib/parent-smart-dashboard";

export const runtime = "nodejs";

/**
 * Parent-only smart dashboard. Without childId: one report per child of this
 * parent. With childId: just that child (ownership checked).
 */
export async function GET(request: Request) {
  const childId = new URL(request.url).searchParams.get("childId") || "";
  if (childId) {
    const { error } = await requireParentOwnsChild(childId);
    if (error) return error;
    const dashboard = getSmartDashboard(childId);
    if (!dashboard) return NextResponse.json({ error: "ملف الطفل غير موجود" }, { status: 404 });
    return NextResponse.json({ dashboards: [dashboard] });
  }
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error ?? NextResponse.json({ error: "يجب تسجيل دخول ولي الأمر أولاً" }, { status: 401 });
  const dashboards = getAllChildren(parent.id)
    .map((c) => getSmartDashboard(c.id))
    .filter(Boolean);
  return NextResponse.json({ dashboards });
}
