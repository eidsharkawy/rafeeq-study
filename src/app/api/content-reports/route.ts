import { NextResponse } from "next/server";
import { getAppBaseUrl, requireChildAccess, requireOwnerSession } from "@/lib/auth";
import {
  countReportsByStatus,
  createReport,
  findOpenDuplicate,
  getGithubConfig,
  listReports,
  lookupReportedItem,
  pushPendingReports,
  pushReportToGithub,
  ReportRateLimitError,
  syncReportStatuses,
} from "@/lib/content-reports";
import {
  REPORT_ITEM_TYPES,
  REPORT_MAX_AUDIO_BYTES,
  REPORT_MAX_NOTE_CHARS,
  REPORT_REASONS,
  type ReportItemType,
  type ReportReason,
} from "@/lib/content-reports-core";
import { childMayAccessOwner, parentMayAccessOwner } from "@/lib/db";

export const runtime = "nodejs";

function audioExt(mime: string): string | null {
  const m = mime.toLowerCase();
  if (m.startsWith("audio/webm") || m.startsWith("video/webm")) return "webm";
  if (m.startsWith("audio/ogg")) return "ogg";
  if (m.startsWith("audio/mp4") || m.startsWith("audio/x-m4a") || m.startsWith("audio/aac")) return "m4a";
  if (m.startsWith("audio/mpeg")) return "mp3";
  if (m.startsWith("audio/wav") || m.startsWith("audio/x-wav")) return "wav";
  return null;
}

/** A student (or a parent previewing as a child) reports a mistake on a question / card / word / lesson summary. */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const type = String(form.get("item_type") || "") as ReportItemType;
  const itemId = String(form.get("item_id") || "").slice(0, 120);
  const reason = String(form.get("reason") || "other") as ReportReason;
  const text = String(form.get("text") || "").trim().slice(0, REPORT_MAX_NOTE_CHARS);
  if (!REPORT_ITEM_TYPES.includes(type) || !itemId || !REPORT_REASONS.includes(reason)) {
    return NextResponse.json({ error: "بيانات البلاغ ناقصة" }, { status: 400 });
  }

  const item = lookupReportedItem(type, itemId);
  if (!item) return NextResponse.json({ error: "العنصر غير موجود" }, { status: 404 });
  const allowed = access.isParent
    ? parentMayAccessOwner(item.ownerId, access.parentId) && childMayAccessOwner(item.ownerId, access.childId)
    : childMayAccessOwner(item.ownerId, access.childId);
  if (!allowed) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  const childId = access.childId!;

  let audio: { buffer: Buffer; ext: string } | null = null;
  const file = form.get("audio");
  if (file && typeof file !== "string" && file.size > 0) {
    if (file.size > REPORT_MAX_AUDIO_BYTES) {
      return NextResponse.json({ error: "التسجيل الصوتي كبير جدًا" }, { status: 413 });
    }
    const ext = audioExt(file.type || "");
    if (!ext) return NextResponse.json({ error: "نوع التسجيل غير مدعوم" }, { status: 415 });
    audio = { buffer: Buffer.from(await file.arrayBuffer()), ext };
  }

  const dup = findOpenDuplicate(childId, item.type, item.id);
  if (dup && !audio && !text) {
    return NextResponse.json({ ok: true, id: dup.id, duplicate: true });
  }

  try {
    const report = createReport({ type: item.type, itemId: item.id, item, childId, reason, text, audio });
    // Fire and forget: the report is already saved, the issue is created in the background.
    if (getGithubConfig()) void pushReportToGithub(report.id, getAppBaseUrl(request));
    return NextResponse.json({ ok: true, id: report.id });
  } catch (e) {
    if (e instanceof ReportRateLimitError) {
      return NextResponse.json(
        { error: "أرسلت بلاغات كتير في آخر ساعة. جرّب بعد شوية." },
        { status: 429 }
      );
    }
    return NextResponse.json({ error: "تعذر حفظ البلاغ" }, { status: 500 });
  }
}

/** Owner admin: list of reports with counts and whether GitHub is configured. */
export async function GET(request: Request) {
  const { error } = await requireOwnerSession();
  if (error) return error;
  const url = new URL(request.url);
  const status = url.searchParams.get("status") || "all";
  await syncReportStatuses(url.searchParams.get("sync") === "1");
  return NextResponse.json({
    githubConfigured: Boolean(getGithubConfig()),
    counts: countReportsByStatus(),
    reports: listReports({ status }),
  });
}

/** Owner admin: send every report that has no GitHub issue yet. */
export async function PUT(request: Request) {
  const { error } = await requireOwnerSession();
  if (error) return error;
  if (!getGithubConfig()) {
    return NextResponse.json({ error: "GITHUB_REPORTS_TOKEN / GITHUB_REPORTS_REPO غير مضبوطين" }, { status: 409 });
  }
  const sent = await pushPendingReports(getAppBaseUrl(request));
  return NextResponse.json({ ok: true, sent });
}
