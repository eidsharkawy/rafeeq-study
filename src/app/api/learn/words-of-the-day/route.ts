import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getWordsOfDay } from "@/lib/words-of-the-day";

export const dynamic = "force-dynamic";

/** Today's five words for the signed-in child (assigned on first view). */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(getWordsOfDay(access.childId!));
}
