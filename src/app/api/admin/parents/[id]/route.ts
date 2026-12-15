import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { updateParentRoleStatus } from "@/lib/db";
import type { ParentStatus } from "@/lib/types";

/** Owner only: approve/disable an account, or convert it parent <-> teacher. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireOwnerSession();
  if (error) return error;

  const { id } = await context.params;
  try {
    const body = (await request.json()) as { status?: ParentStatus; role?: string };
    if (body.status !== undefined && body.status !== "active" && body.status !== "disabled") {
      return NextResponse.json({ error: "حالة غير صالحة" }, { status: 400 });
    }
    if (body.role !== undefined && body.role !== "parent" && body.role !== "teacher") {
      return NextResponse.json({ error: "دور غير صالح" }, { status: 400 });
    }
    if (body.status === undefined && body.role === undefined) {
      return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    }

    const result = updateParentRoleStatus(id, {
      status: body.status,
      role: body.role as "parent" | "teacher" | undefined,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ ok: true, parent: result.parent });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
