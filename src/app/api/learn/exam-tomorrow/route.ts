import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { examTomorrowData } from "@/lib/perf-ideas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(examTomorrowData(access.childId!));
}
