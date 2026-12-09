import { NextResponse } from "next/server";
import { resolveChildAccess } from "@/lib/auth";
import { getChildOwnerParentId } from "@/lib/db";
import { isValidPushSubscription } from "@/lib/next-ten-core";
import { deletePushSubscription, pushDeviceCount, pushPublicKey, savePushSubscription } from "@/lib/next-ten";
export const dynamic = "force-dynamic";
async function who(request: Request) {
  const access = await resolveChildAccess(request);
  if (!access.childId && !access.parentId) return null;
  const parentId = access.parentId || (access.childId ? getChildOwnerParentId(access.childId) : null) || "";
  return { access, parentId };
}
export async function GET(request: Request) {
  const ctx = await who(request);
  if (!ctx) return NextResponse.json({ error: "سجّل دخول الأول" }, { status: 401 });
  return NextResponse.json({ publicKey: pushPublicKey(), devices: pushDeviceCount(ctx.parentId, ctx.access.childId || "") });
}
export async function POST(request: Request) {
  const ctx = await who(request);
  if (!ctx) return NextResponse.json({ error: "سجّل دخول الأول" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { subscription?: unknown; role?: string };
  if (!isValidPushSubscription(body.subscription))
    return NextResponse.json({ error: "اشتراك غير صالح" }, { status: 400 });
  const sub = body.subscription;
  savePushSubscription({
    endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth,
    parentId: ctx.parentId, childId: ctx.access.childId || "",
    role: body.role === "parent" && ctx.access.isParent ? "parent" : "child",
  });
  return NextResponse.json({ ok: true, devices: pushDeviceCount(ctx.parentId, ctx.access.childId || "") });
}
export async function DELETE(request: Request) {
  const ctx = await who(request);
  if (!ctx) return NextResponse.json({ error: "سجّل دخول الأول" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { endpoint?: string };
  if (body.endpoint) deletePushSubscription(String(body.endpoint));
  return NextResponse.json({ ok: true });
}
