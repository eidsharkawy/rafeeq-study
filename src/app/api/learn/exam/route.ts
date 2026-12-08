import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { createMockExam, getExamOptions, listMockExams, mockExamDefaultsForChild } from "@/lib/learning";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  return NextResponse.json({ subjects: getExamOptions(childId), history: listMockExams(childId), defaults: mockExamDefaultsForChild(childId) });
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  try {
    const body = (await request.json()) as { subject_id?: string; unit_ids?: unknown; count?: number; seconds_per_question?: number };
    const unitIds = Array.isArray(body.unit_ids) ? body.unit_ids.map(String).slice(0, 50) : [];
    const result = createMockExam(access.childId!, String(body.subject_id || ""), unitIds, Number(body.count) || 10, Number(body.seconds_per_question) || undefined);
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result, { status: 201 });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
