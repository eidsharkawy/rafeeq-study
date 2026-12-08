import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { getSiblingCompetitionForParent } from "@/lib/sibling-competition";

export const dynamic = "force-dynamic";

/** Weekly sibling standings + history for the signed-in parent's children. */
export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const competition = getSiblingCompetitionForParent(parent.id);
  if (!competition) {
    return NextResponse.json({ error: "المسابقة محتاجة طفلين على الأقل" }, { status: 404 });
  }
  return NextResponse.json(competition);
}
