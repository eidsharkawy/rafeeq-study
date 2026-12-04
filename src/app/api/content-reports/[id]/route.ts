import { NextResponse } from "next/server";
import { getAppBaseUrl, requireOwnerSession } from "@/lib/auth";
import { getGithubConfig, getReport, pushReportToGithub, setReportStatus } from "@/lib/content-reports";
import { REPORT_STATUSES, type ReportStatus } from "@/lib/content-reports-core";

export const runtime = "nodejs";

/** Owner admin: change a report's status, or retry sending it to GitHub ({ retry: true }). */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { error } = await requireOwnerSession();
  if (error) return error;
  const { id } = await context.params;
  if (!getReport(id)) return NextResponse.json({ error: "البلاغ غير موجود" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { status?: string; retry?: boolean };
  if (body.retry) {
    if (!getGithubConfig()) {
      return NextResponse.json({ error: "GITHUB_REPORTS_TOKEN / GITHUB_REPORTS_REPO غير مضبوطين" }, { status: 409 });
    }
    const report = await pushReportToGithub(id, getAppBaseUrl(request));
    return NextResponse.json({ ok: true, report });
  }
  if (body.status && (REPORT_STATUSES as readonly string[]).includes(body.status)) {
    setReportStatus(id, body.status as ReportStatus);
    return NextResponse.json({ ok: true, report: getReport(id) });
  }
  return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
}
