import { NextResponse } from "next/server";
import { requireTeacherSession } from "@/lib/auth";
import { issueCertificate, listTeacherCertificates } from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** Certificates the teacher issued to approved students of their class. */
export async function GET() {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  return NextResponse.json({ certificates: listTeacherCertificates(teacher.id) });
}

export async function POST(request: Request) {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = issueCertificate(teacher.id, {
    memberId: String(b.member_id || ""),
    title: String(b.title || ""),
    reason: String(b.reason || ""),
  });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result, { status: 201 });
}
