import { NextResponse } from "next/server";
import { requireFolderAccess } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { allowRequest, getClientIp } from "@/lib/rate-limit";
import { requireMayAddSources } from "@/lib/source-access";
import { parseYouTubeUrl } from "@/lib/youtube";
import { toPublicImport } from "@/lib/youtube-public";
import {
  MAX_QUEUED_IMPORTS,
  createYoutubeImport,
  enqueueYoutubeImport,
  failOrphanedYoutubeImports,
  isImportActive,
  listOpenYoutubeImports,
  queueLength,
} from "@/lib/youtube-jobs";

export const runtime = "nodejs";

/** Adding a YouTube link follows the "add sources" permission. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { folder_id?: string; url?: string };
  const folderId = String(body.folder_id || "");
  if (!folderId) return NextResponse.json({ error: "اختار المادة الأول" }, { status: 400 });
  const { access, parent, error } = await requireMayAddSources(folderId, request);
  if (error || !parent) return error!;

  const parsed = parseYouTubeUrl(String(body.url || ""));
  if (!parsed) {
    return NextResponse.json(
      { error: "الرابط مش صحيح. ابعت رابط فيديو واحد من youtube.com أو youtu.be." },
      { status: 400 }
    );
  }

  const who = access.isStudent ? access.childId : access.parentId;
  const limit = access.isStudent ? 8 : 30;
  if (
    !allowRequest(`yt-add:${who}`, limit, 60 * 60 * 1000) ||
    !allowRequest(`yt-add-ip:${getClientIp(request)}`, 60, 60 * 60 * 1000)
  ) {
    return NextResponse.json({ error: "أضفت روابط كتير في وقت قصير. استنى شوية وحاول تاني." }, { status: 429 });
  }

  failOrphanedYoutubeImports();
  const existingSource = getDb()
    .prepare("SELECT id FROM lesson_sources WHERE folder_id = ? AND source_url = ?")
    .get(folderId, parsed.canonicalUrl);
  if (existingSource) {
    return NextResponse.json({ error: "الفيديو ده متضاف قبل كده في المادة دي." }, { status: 409 });
  }
  const open = listOpenYoutubeImports(folderId).find((i) => i.video_id === parsed.videoId && isImportActive(i.id));
  if (open) return NextResponse.json({ import: toPublicImport(open, access) }, { status: 200 });
  if (queueLength() >= MAX_QUEUED_IMPORTS) {
    return NextResponse.json({ error: "فيه فيديوهات كتير بتتعالج دلوقتي. حاول بعد شوية." }, { status: 429 });
  }

  const row = createYoutubeImport({
    folderId,
    addedBy: access.isParent ? "parent" : access.childId || "parent",
    parentId: parent.id,
    url: parsed.canonicalUrl,
    videoId: parsed.videoId,
  });
  enqueueYoutubeImport(row.id);
  return NextResponse.json({ import: toPublicImport(row, access) }, { status: 201 });
}

/** Imports of a folder that are still running or failed. */
export async function GET(request: Request) {
  const folderId = new URL(request.url).searchParams.get("folderId") || "";
  if (!folderId) return NextResponse.json({ error: "folderId مطلوب" }, { status: 400 });
  const { access, error } = await requireFolderAccess(folderId, request);
  if (error) return error;
  failOrphanedYoutubeImports();
  return NextResponse.json({
    imports: listOpenYoutubeImports(folderId).map((r) => toPublicImport(r, access)),
  });
}
