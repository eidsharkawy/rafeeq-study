import { NextResponse } from "next/server";
import { getDb, getFolderOwnerChildId, parentMayAccessOwner } from "@/lib/db";
import { requireScienceLabParent } from "@/lib/science-lab-access";
import { maybeGenerateScienceLabs } from "@/lib/science-lab-ai";
import type { Folder } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const { parent, error } = await requireScienceLabParent();
  if (error || !parent) return error!;

  const body = (await request.json().catch(() => ({}))) as {
    subjectFolderId?: string;
    folderId?: string;
  };
  const targetId = String(body.subjectFolderId || body.folderId || "").trim();
  if (!targetId) {
    return NextResponse.json({ error: "subjectFolderId مطلوب" }, { status: 400 });
  }

  const ownerChildId = getFolderOwnerChildId(targetId);
  if (!ownerChildId) {
    return NextResponse.json({ error: "المجلد غير موجود" }, { status: 404 });
  }
  if (parent.role !== "owner" && !parentMayAccessOwner(ownerChildId, parent.id)) {
    return NextResponse.json({ error: "غير مسموح" }, { status: 403 });
  }

  const folder = getDb()
    .prepare("SELECT * FROM folders WHERE id = ?")
    .get(targetId) as unknown as Folder | undefined;
  if (!folder) {
    return NextResponse.json({ error: "المجلد غير موجود" }, { status: 404 });
  }
  if (folder.subject_type !== "science") {
    return NextResponse.json({ error: "هذه الخدمة لمادة العلوم فقط" }, { status: 400 });
  }

  const result = await maybeGenerateScienceLabs(targetId);
  return NextResponse.json(result);
}
