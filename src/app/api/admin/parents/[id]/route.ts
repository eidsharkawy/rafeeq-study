import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { updateParentStatus } from "@/lib/db";
import type { ParentStatus } from "@/lib/types";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireOwnerSession();
  if (error) return error;

  const { id } = await context.params;
  try {
    const body = (await request.json()) as { status?: ParentStatus };
    if (body.status !== "active" && body.status !== "disabled") {
      return NextResponse.json({ error: "حالة غير صالحة" }, { status: 400 });
    }

    const result = updateParentStatus(id, body.status);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ ok: true, parent: result.parent });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
