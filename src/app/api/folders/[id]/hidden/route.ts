import { NextResponse } from "next/server";
import { requireFolderAccess } from "@/lib/auth";
import { setFolderHidden } from "@/lib/db";

/** Hide or show a shared book / subject folder for the active child only. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const { access, error } = await requireFolderAccess(id, request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as { hidden?: boolean };
  setFolderHidden(access.childId!, id, Boolean(body.hidden));
  return NextResponse.json({ ok: true, hidden: Boolean(body.hidden) });
}
