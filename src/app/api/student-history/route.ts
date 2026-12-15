import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getStudentHistory } from "@/lib/student-history";

export const dynamic = "force-dynamic";

/**
 * سجل الطالب نفسه: الجلسة تحدد الطالب، ولا نقبل childId من العميل.
 * الطالب المسجل يرى سجله فقط من غير دخول ولي الأمر.
 */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(getStudentHistory(access.childId!));
}
