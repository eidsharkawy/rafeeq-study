import { NextResponse } from "next/server";
import { requireParentOwnsChild } from "@/lib/auth";
import { getVerifyReport } from "@/lib/content-verify";
import { contentOwnerIdsForChild } from "@/lib/db";

export const runtime = "nodejs";

/** Parent glance: what the automatic content check moved / hid for one child. */
export async function GET(request: Request) {
  const childId = new URL(request.url).searchParams.get("childId") || "";
  const { error } = await requireParentOwnsChild(childId);
  if (error) return error;
  return NextResponse.json({ report: getVerifyReport(contentOwnerIdsForChild(childId)) });
}
