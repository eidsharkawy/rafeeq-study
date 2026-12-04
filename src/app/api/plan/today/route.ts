import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getTodayPlan } from "@/lib/study-plan";

export const dynamic = "force-dynamic";

/** The signed-in child's plan for today. `{ plan: null }` when no plan is switched on (or a parent is browsing as the child). */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  if (!access.isStudent || !access.childId) return NextResponse.json({ plan: null });
  return NextResponse.json({ plan: getTodayPlan(access.childId) });
}
