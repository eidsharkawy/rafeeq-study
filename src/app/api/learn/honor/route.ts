import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getChildOwnerParentId } from "@/lib/db";
import { honorBoard } from "@/lib/next-ten";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const parentId = access.parentId || getChildOwnerParentId(access.childId!);
  if (!parentId) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  return NextResponse.json(honorBoard(parentId));
}
