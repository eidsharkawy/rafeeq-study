import { NextResponse } from "next/server";
import { KG_ACTIVITIES, type KgActivityKind } from "@/lib/kg-engine";
import { KgProgressError, recordKgProgress } from "@/lib/kg";
import { requireKgAccess } from "@/lib/kg-access";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ unitId: string }> }
) {
  const { access, error } = await requireKgAccess(request, { write: true });
  if (error) return error;

  if (!access.childId) {
    return NextResponse.json({ error: "يجب تسجيل دخول الطالب أولاً" }, { status: 401 });
  }

  const { unitId } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    activity?: string;
    mistakes?: number;
    hints?: number;
  };

  if (!body.activity || !KG_ACTIVITIES.includes(body.activity as KgActivityKind)) {
    return NextResponse.json({ error: "نوع النشاط غير صالح" }, { status: 400 });
  }

  try {
    const result = recordKgProgress(
      access.childId,
      unitId,
      body.activity as KgActivityKind,
      body.mistakes ?? 0
    );
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof KgProgressError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
