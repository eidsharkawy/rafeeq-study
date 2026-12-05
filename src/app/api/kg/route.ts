import { NextResponse } from "next/server";
import { listKgUnits } from "@/lib/kg";
import { requireKgAccess } from "@/lib/kg-access";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { access, libraryId, error } = await requireKgAccess(request, { write: false });
  if (error) return error;

  const listing = listKgUnits(libraryId, access.isStudent ? access.childId : null);
  return NextResponse.json({
    ...listing,
    isStudent: access.isStudent,
    isPreview: !access.isStudent,
  });
}
