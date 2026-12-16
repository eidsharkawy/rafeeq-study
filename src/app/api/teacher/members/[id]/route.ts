import { NextResponse } from "next/server";
import { requireApprovedSchoolTeacherSession } from "@/lib/auth";
import { decideMember } from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** Approve or reject a join request in the teacher's own class. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { action?: string; class_id?: string };
  if (body.action !== "approve" && body.action !== "reject") {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const result = decideMember(teacher.id, id, body.action === "approve", body.class_id || null);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
