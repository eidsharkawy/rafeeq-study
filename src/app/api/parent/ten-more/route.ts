import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { getAllChildren } from "@/lib/db";
import { familyMonthlyGoal, saturdayParentView, sendSmartReminders, setFamilyMonthlyGoal } from "@/lib/ten-more";

export const dynamic = "force-dynamic";

/** Parent side: Saturday results, monthly family goal, board-photo kids, smart reminders. */
export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const kids = getAllChildren(parent.id).map((c) => ({
    id: c.id, name: c.name, avatar: c.avatar, grade_level: c.grade_level, library_id: c.library_id || "",
  }));
  return NextResponse.json({
    saturday: saturdayParentView(parent.id),
    familyMonthly: familyMonthlyGoal(parent.id),
    kids,
  });
}

export async function POST(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action === "family-monthly-set") {
    const r = setFamilyMonthlyGoal(parent.id, body.target, body.reward);
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  if (body.action === "smart-reminders-send") {
    return NextResponse.json(await sendSmartReminders(parent.id));
  }
  return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
}
