import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { setTeacherClassesEnabled, teacherClassesFlagSource } from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** Owner only: is the teacher-classes feature on, and how. */
export async function GET() {
  const { error } = await requireOwnerSession();
  if (error) return error;
  return NextResponse.json({ flag: teacherClassesFlagSource() });
}

/** Owner only: switch teacher classes on/off. Env TEACHER_CLASSES=1 keeps it on. */
export async function POST(request: Request) {
  const { error } = await requireOwnerSession();
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as { enabled?: boolean };
  if (typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  setTeacherClassesEnabled(body.enabled);
  return NextResponse.json({ flag: teacherClassesFlagSource() });
}
