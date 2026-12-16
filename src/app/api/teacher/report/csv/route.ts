import { requireApprovedSchoolTeacherSession } from "@/lib/auth";
import { buildClassResultsCsv } from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** Class results CSV download (UTF-8 BOM so Arabic opens right in Excel). */
export async function GET(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  const classId = new URL(request.url).searchParams.get("class_id");
  const csv = buildClassResultsCsv(teacher.id, classId);
  if (csv === null) {
    return new Response(JSON.stringify({ error: "معندكش فصل لسه" }), {
      status: 400,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="class-results.csv"',
      "Cache-Control": "no-store",
    },
  });
}
