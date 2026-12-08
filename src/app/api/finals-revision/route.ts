import { NextResponse } from "next/server";
import { requireChildAccess, requireParentOwnsChild } from "@/lib/auth";
import { dayKey } from "@/lib/dates";
import {
  completeFinalsDay,
  createFinalsPlan,
  DEFAULT_FINALS_WINDOWS,
  getFinalsDaySet,
  getFinalsPlanView,
  setFinalsPlanEnabled,
  type FinalsAnswer,
  type FinalsWindows,
} from "@/lib/finals-revision";

export const dynamic = "force-dynamic";

/**
 * Finals revision queue.
 * GET (child): today's short set, or { set: null } on Fridays / outside the plan / no plan.
 * GET ?childId= (parent): the child's full dated plan for review.
 * POST { action: "complete", day, answers } (child): record a finished set.
 * POST { action: "create" | "enable" | "disable", childId, windows? } (parent):
 *   create/regenerate the plan — this is the approval step; nothing runs before it.
 */
export async function GET(request: Request) {
  const childId = new URL(request.url).searchParams.get("childId") || "";
  if (childId) {
    const { parent, error } = await requireParentOwnsChild(childId);
    if (error || !parent) return error!;
    return NextResponse.json({ plan: getFinalsPlanView(childId) });
  }
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json({ set: getFinalsDaySet(access.childId!, dayKey()) });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "");

  if (action === "complete") {
    const { access, error } = await requireChildAccess(request);
    if (error) return error;
    const day = String(body.day || dayKey());
    const answers = (Array.isArray(body.answers) ? body.answers : []) as FinalsAnswer[];
    return NextResponse.json(completeFinalsDay(access.childId!, day, answers));
  }

  if (action === "create" || action === "enable" || action === "disable") {
    const childId = String(body.childId || "");
    const { parent, error } = await requireParentOwnsChild(childId);
    if (error || !parent) return error!;
    if (action === "create") {
      const windows = { ...DEFAULT_FINALS_WINDOWS, ...((body.windows as Partial<FinalsWindows>) || {}) };
      return NextResponse.json({ ok: true, plan: createFinalsPlan(childId, windows) });
    }
    setFinalsPlanEnabled(childId, action === "enable");
    return NextResponse.json({ ok: true, plan: getFinalsPlanView(childId) });
  }

  return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
}
