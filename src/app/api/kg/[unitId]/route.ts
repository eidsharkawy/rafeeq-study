import { NextResponse } from "next/server";
import { getKgUnit } from "@/lib/kg";
import { requireKgAccess } from "@/lib/kg-access";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ unitId: string }> }
) {
  const { access, libraryId, error } = await requireKgAccess(request, { write: false });
  if (error) return error;

  const { unitId } = await context.params;
  const detail = getKgUnit(unitId, access.isStudent ? access.childId : null);
  if (!detail) {
    return NextResponse.json({ error: "الوحدة غير موجودة" }, { status: 404 });
  }
  if (access.isStudent && detail.unit.library_id !== libraryId) {
    return NextResponse.json({ error: "الوحدة غير موجودة" }, { status: 404 });
  }

  return NextResponse.json({
    unit: detail.unit,
    neighbors: detail.neighbors,
    progress: detail.progress,
    unitCompleted: detail.unitCompleted,
    nextUnitId: detail.nextUnitId,
    isStudent: access.isStudent,
    isPreview: !access.isStudent,
  });
}
