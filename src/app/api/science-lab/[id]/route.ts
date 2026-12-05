import { NextResponse } from "next/server";
import { getLabById } from "@/lib/science-lab";
import { canAccessScienceFolder, requireScienceLabAccess } from "@/lib/science-lab-access";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { access, error } = await requireScienceLabAccess(request, { write: false });
  if (error) return error;

  const { id } = await context.params;
  const lab = getLabById(id, { childId: access.childId, isStudent: access.isStudent });
  if (!lab) {
    return NextResponse.json({ error: "التجربة غير موجودة" }, { status: 404 });
  }
  if (!canAccessScienceFolder(access, lab.unit_folder_id)) {
    return NextResponse.json({ error: "غير موجود" }, { status: 404 });
  }

  return NextResponse.json({
    lab,
    isStudent: access.isStudent,
    readOnly: !access.isStudent,
  });
}
