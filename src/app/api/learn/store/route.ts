import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { buyStoreItem, equipStoreItem, storeState } from "@/lib/next-ten";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(storeState(access.childId!));
}
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as { action?: string; itemId?: string; slot?: string };
  const result = body.action === "buy" ? buyStoreItem(access.childId!, String(body.itemId || ""))
    : body.action === "unequip" ? equipStoreItem(access.childId!, null, String(body.slot || ""))
    : equipStoreItem(access.childId!, String(body.itemId || ""));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
