import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { todaySchedule } from "@/lib/next-ten";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(todaySchedule(access.childId!));
}
