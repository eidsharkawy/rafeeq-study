import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getSiblingCompetitionForChild } from "@/lib/sibling-competition";

export const dynamic = "force-dynamic";

/** Weekly sibling competition for the signed-in child (own family only). */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const competition = getSiblingCompetitionForChild(access.childId!);
  if (!competition) {
    return NextResponse.json({ error: "المسابقة محتاجة أخين على الأقل" }, { status: 404 });
  }
  return NextResponse.json(competition);
}
