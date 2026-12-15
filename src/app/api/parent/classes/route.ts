import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import {
  getParentClassOverview,
  parentMarkSeen,
  parentUnblock,
  parentWithdraw,
  teacherClassesEnabled,
} from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** Classes of the parent's own children + new-join alerts. */
export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  if (!teacherClassesEnabled()) {
    return NextResponse.json({ error: "ميزة الفصول مش مفعّلة حالياً", code: "flag_off" }, { status: 403 });
  }
  return NextResponse.json(getParentClassOverview(parent.id));
}

/** action: "withdraw" | "unblock" | "seen" {class_id, child_id}.
 *  Withdraw/unblock stay available even if the flag is off (safety exit). */
export async function POST(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const classId = String(body.class_id || "");
  const childId = String(body.child_id || "");
  const fn =
    body.action === "withdraw"
      ? parentWithdraw
      : body.action === "unblock"
        ? parentUnblock
        : body.action === "seen"
          ? parentMarkSeen
          : null;
  if (!fn) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  const result = fn(parent.id, classId, childId);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
