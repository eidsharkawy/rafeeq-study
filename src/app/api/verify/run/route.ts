import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { runVerification } from "@/lib/content-verify";

export const runtime = "nodejs";

/** Run the pending verification queue now (normally it runs by itself ~20s after a save). */
export async function POST() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const summary = await runVerification();
  return NextResponse.json({ summary });
}
