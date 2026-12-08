import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { getWordsOfDayForParent } from "@/lib/words-of-the-day";

export const dynamic = "force-dynamic";

/** Today's words + learned status for the signed-in parent's children. */
export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  return NextResponse.json(getWordsOfDayForParent(parent.id));
}
