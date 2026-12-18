import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAllChildren } from "@/lib/db";
import { allowRequest, getClientIp } from "@/lib/rate-limit";
import { getWeeklyReportsForChildren, resolveWeek } from "@/lib/weekly-parent-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function tokenOk(request: Request): boolean {
  const expected = process.env.WEEKLY_REPORT_TOKEN || "";
  if (expected.length < 16) return false;
  const header = request.headers.get("x-report-token") || "";
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const given = header || bearer;
  if (!given) return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Owner-only JSON: the weekly report of every child. Authenticated with a secret token sent in the
 * `x-report-token` header (or `Authorization: Bearer`), compared with env WEEKLY_REPORT_TOKEN.
 * Query: ?week=current|last|YYYY-MM-DD  &childId=<id> (optional).
 */
export async function GET(request: Request) {
  // Throttle token guessing per IP (Wonder audit round 3): the token is
  // long and timing-safe compared, this caps the guessing rate itself.
  if (!allowRequest(`owner-weekly:${getClientIp(request)}`, 30, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "محاولات كتير، استنى شوية" }, { status: 429 });
  }
  if (!process.env.WEEKLY_REPORT_TOKEN || process.env.WEEKLY_REPORT_TOKEN.length < 16) {
    return NextResponse.json({ error: "التقرير الأسبوعي غير مفعّل على هذا السيرفر" }, { status: 503 });
  }
  if (!tokenOk(request)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const week = resolveWeek(params.get("week"));
  const only = params.get("childId");
  const ids = getAllChildren()
    .map((c) => c.id)
    .filter((id) => !only || id === only);
  const reports = getWeeklyReportsForChildren(ids, week);
  return NextResponse.json(
    {
      generatedAt: new Date().toISOString(),
      week,
      children: reports,
      digest: reports.map((r) => r.digest).join("\n\n"),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
