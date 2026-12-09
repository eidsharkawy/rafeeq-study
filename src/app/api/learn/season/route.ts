import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { SEASON_NAMES } from "@/lib/next-ten-core";
import { seasonForChild } from "@/lib/next-ten";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const season = seasonForChild(access.childId!);
  return NextResponse.json({ ...season, name: SEASON_NAMES[season.seasonKey.slice(5)] || "بطولة الشهر" });
}
