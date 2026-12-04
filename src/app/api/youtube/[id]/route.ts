import { NextResponse } from "next/server";
import { requireFolderAccess } from "@/lib/auth";
import { allowRequest } from "@/lib/rate-limit";
import { accessMayAddSources } from "@/lib/source-access";
import {
  MAX_QUEUED_IMPORTS,
  deleteYoutubeImport,
  enqueueYoutubeImport,
  getYoutubeImport,
  isImportActive,
  queueLength,
} from "@/lib/youtube-jobs";
import { toPublicImport } from "@/lib/youtube-public";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

async function load(id: string, request: Request) {
  const row = getYoutubeImport(id);
  if (!row) return { error: NextResponse.json({ error: "الطلب غير موجود" }, { status: 404 }) };
  const { access, error } = await requireFolderAccess(row.folder_id, request);
  if (error) return { error };
  const mine = access.isParent || (access.isStudent && access.childId === row.added_by);
  if (!mine || !accessMayAddSources(access)) {
    return { error: NextResponse.json({ error: "مش مسموح" }, { status: 403 }) };
  }
  return { row, access };
}

/** Retry a failed import. */
export async function POST(request: Request, context: Ctx) {
  const { id } = await context.params;
  const r = await load(id, request);
  if (r.error) return r.error;
  const { row, access } = r;
  if (row.status !== "error") return NextResponse.json({ import: toPublicImport(row, access) });
  const who = access.isStudent ? access.childId : access.parentId;
  if (!allowRequest(`yt-add:${who}`, access.isStudent ? 8 : 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "حاولت كتير في وقت قصير. استنى شوية." }, { status: 429 });
  }
  if (!isImportActive(id) && queueLength() >= MAX_QUEUED_IMPORTS) {
    return NextResponse.json({ error: "فيه فيديوهات كتير بتتعالج دلوقتي. حاول بعد شوية." }, { status: 429 });
  }
  getDb()
    .prepare("UPDATE youtube_imports SET status = 'queued', stage = '', error = '', updated_at = ? WHERE id = ?")
    .run(new Date().toISOString(), id);
  enqueueYoutubeImport(id);
  return NextResponse.json({ import: toPublicImport(getYoutubeImport(id)!, access) });
}

/** Dismiss a failed or queued import. */
export async function DELETE(request: Request, context: Ctx) {
  const { id } = await context.params;
  const r = await load(id, request);
  if (r.error) return r.error;
  if (r.row.status === "working" || isImportActive(id)) {
    return NextResponse.json({ error: "الفيديو لسه بيتعالج. استنى لما يخلص." }, { status: 409 });
  }
  deleteYoutubeImport(id);
  return NextResponse.json({ ok: true });
}
