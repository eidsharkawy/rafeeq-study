import { NextResponse } from "next/server";
import { getLabById, recordLabProgress } from "@/lib/science-lab";
import { canAccessScienceFolder, requireScienceLabAccess } from "@/lib/science-lab-access";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { access, error } = await requireScienceLabAccess(request, { write: true });
  if (error || !access.childId) return error!;

  const { id } = await context.params;
  const existing = getLabById(id, { childId: access.childId, isStudent: true });
  if (!existing) {
    return NextResponse.json({ error: "التجربة غير موجودة" }, { status: 404 });
  }
  if (!canAccessScienceFolder(access, existing.unit_folder_id)) {
    return NextResponse.json({ error: "غير موجود" }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    predicted?: boolean;
    predictText?: string;
    reveal?: boolean;
    checks?: Array<{ index: number; answer: string }>;
  };

  const result = recordLabProgress(access.childId, id, {
    predicted: Boolean(body.predicted),
    predictText: typeof body.predictText === "string" ? body.predictText : undefined,
    reveal: Boolean(body.reveal),
    checks: Array.isArray(body.checks) ? body.checks : undefined,
  });

  if (!result) {
    return NextResponse.json({ error: "التجربة غير موجودة" }, { status: 404 });
  }
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}
