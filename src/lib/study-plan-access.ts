import { NextResponse } from "next/server";
import { requireParentOwnsChild, requireParentSession } from "./auth";
import { studyPlanEnabledFor } from "./study-plan";
import type { ParentAccount } from "./types";

/** A signed-in parent who may use the study plan (owner, or everyone once the flag is on). Others get a plain 404. */
export async function requirePlanParent(): Promise<{ parent: ParentAccount | null; error: NextResponse | null }> {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return { parent: null, error };
  if (!studyPlanEnabledFor(parent)) return { parent: null, error: NextResponse.json({ error: "غير موجود" }, { status: 404 }) };
  return { parent, error: null };
}

/** Same, and the child must belong to this parent. */
export async function requirePlanParentOfChild(childId: string) {
  const gate = await requirePlanParent();
  if (gate.error || !gate.parent) return gate;
  if (!childId) return { parent: null, error: NextResponse.json({ error: "اختر الطفل" }, { status: 400 }) };
  const owns = await requireParentOwnsChild(childId);
  if (owns.error) return { parent: null, error: owns.error };
  return { parent: gate.parent, error: null };
}
