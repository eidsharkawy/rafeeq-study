import { NextResponse } from "next/server";
import { getAllChildren } from "@/lib/db";
import { dayKey } from "@/lib/dates";
import { getParentPlanView, savePlanSettings, studyPlanFlagSource, type PlanSettingsPatch } from "@/lib/study-plan";
import { requirePlanParent, requirePlanParentOfChild } from "@/lib/study-plan-access";

export const dynamic = "force-dynamic";

/** GET: without childId, the parent's children; with childId, that child's plan view (today, week, streak, overdue). */
export async function GET(request: Request) {
  const childId = new URL(request.url).searchParams.get("childId") || "";
  if (!childId) {
    const { parent, error } = await requirePlanParent();
    if (error || !parent) return error!;
    return NextResponse.json({
      children: getAllChildren(parent.id).map((c) => ({ id: c.id, name: c.name, avatar: c.avatar, grade_level: c.grade_level })),
      isOwner: parent.role === "owner",
      flag: parent.role === "owner" ? studyPlanFlagSource() : undefined,
    });
  }
  const { parent, error } = await requirePlanParentOfChild(childId);
  if (error || !parent) return error!;
  const view = getParentPlanView(childId, dayKey());
  if (!view) return NextResponse.json({ error: "ملف الطفل غير موجود" }, { status: 404 });
  return NextResponse.json({ ...view, isOwner: parent.role === "owner" });
}

/** PUT: create / change the plan settings (also turns the plan on or off with `enabled`). */
export async function PUT(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const childId = String(body.childId || "");
  const { parent, error } = await requirePlanParentOfChild(childId);
  if (error || !parent) return error!;
  const patch: PlanSettingsPatch = {};
  if ("enabled" in body) patch.enabled = Boolean(body.enabled);
  if ("subjects" in body) patch.subjects = body.subjects === null ? null : Array.isArray(body.subjects) ? body.subjects.map(String) : null;
  if ("per_day" in body) patch.per_day = Number(body.per_day);
  if ("per_subject" in body && body.per_subject && typeof body.per_subject === "object") patch.per_subject = body.per_subject as Record<string, number>;
  if ("study_days" in body && Array.isArray(body.study_days)) patch.study_days = body.study_days.map(Number);
  if ("start_date" in body) patch.start_date = body.start_date ? String(body.start_date) : null;
  if ("threshold" in body) patch.threshold = Number(body.threshold);
  if ("lock_extras" in body) patch.lock_extras = Boolean(body.lock_extras);
  const result = savePlanSettings(childId, patch, dayKey());
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, plan: result.settings });
}
