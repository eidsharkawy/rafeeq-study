import { NextResponse } from "next/server";
import { requireParentSession, resolveChildAccess } from "@/lib/auth";
import { backupStatus, monthCompare, perfSummaryLastDays } from "@/lib/perf-ideas";

export const dynamic = "force-dynamic";

/** Parent-only: slow/error summary, backup status, month-vs-month progress. */
export async function GET(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const access = await resolveChildAccess(request);
  return NextResponse.json({
    perf: perfSummaryLastDays(7),
    backup: backupStatus(),
    month: access.childId ? monthCompare(access.childId) : null,
  });
}
