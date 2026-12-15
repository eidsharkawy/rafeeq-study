import { NextResponse } from "next/server";
import { resolveChildAccess } from "@/lib/auth";
import {
  getStudentClassState,
  requestJoin,
  studentWithdraw,
  teacherClassesEnabled,
} from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** Student session only: a parent/teacher browsing cannot join for a child. */
async function requireStudent() {
  const access = await resolveChildAccess();
  if (!access.isStudent || !access.childId) {
    return {
      childId: null,
      error: NextResponse.json(
        { error: "ادخل بحساب الطالب نفسه عشان تشوف فصلك", code: "student_only" },
        { status: 403 }
      ),
    };
  }
  return { childId: access.childId, error: null };
}

export async function GET() {
  if (!teacherClassesEnabled()) {
    return NextResponse.json({ error: "ميزة الفصول مش مفعّلة حالياً", code: "flag_off" }, { status: 403 });
  }
  const { childId, error } = await requireStudent();
  if (error || !childId) return error!;
  return NextResponse.json(getStudentClassState(childId));
}

/** action: "join" {code} | "withdraw" {class_id} */
export async function POST(request: Request) {
  const { childId, error } = await requireStudent();
  if (error || !childId) return error!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action === "join") {
    const result = requestJoin(childId, body.code);
    if ("error" in result) {
      const status = result.code === "locked" ? 429 : result.code === "flag_off" ? 403 : 400;
      return NextResponse.json({ error: result.error, code: result.code }, { status });
    }
    return NextResponse.json(result, { status: 201 });
  }
  if (body.action === "withdraw") {
    // Withdrawal stays available even if the flag was switched off.
    const result = studentWithdraw(childId, String(body.class_id || ""));
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  }
  return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
}
