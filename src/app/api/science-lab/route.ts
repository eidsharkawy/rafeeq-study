import { NextResponse } from "next/server";
import { listLabsForFolder } from "@/lib/science-lab";
import { canAccessScienceFolder, requireScienceLabAccess } from "@/lib/science-lab-access";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { access, error } = await requireScienceLabAccess(request, { write: false });
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const folderId = (searchParams.get("folderId") || "").trim();
  if (!folderId) {
    return NextResponse.json({ error: "folderId مطلوب" }, { status: 400 });
  }
  if (!canAccessScienceFolder(access, folderId)) {
    return NextResponse.json({ error: "غير موجود" }, { status: 404 });
  }

  const labs = listLabsForFolder(folderId, access.childId);
  return NextResponse.json({
    labs,
    isStudent: access.isStudent,
    readOnly: !access.isStudent,
  });
}
