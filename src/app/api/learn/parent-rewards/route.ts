import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { listParentRewardsForChild } from "@/lib/eight-ideas";

export const dynamic = "force-dynamic";

/** مكافآت ولي الأمر كما يراها الطفل (تقدمه نحو الهدية). */
export async function GET() {
  const { access, error } = await requireChildAccess();
  if (error) return error;
  return NextResponse.json({ rewards: listParentRewardsForChild(access.childId!) });
}
