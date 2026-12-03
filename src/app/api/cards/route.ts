import { NextResponse } from "next/server";
import { requireChildAccess, requireFolderAccess, requireParentOwnsFolder } from "@/lib/auth";
import { addStudyCards, getCardsByFolder } from "@/lib/db";

export async function GET(request: Request) {
  const { error } = await requireChildAccess(request);
  if (error) return error;

  const { searchParams } = new URL(request.url);
  const folderId = searchParams.get("folderId");
  if (!folderId) {
    return NextResponse.json({ cards: [] });
  }
  const folderCheck = await requireFolderAccess(folderId, request);
  if (folderCheck.error) return folderCheck.error;

  return NextResponse.json({ cards: getCardsByFolder(folderId, true) });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      folder_id?: string;
      replaceSamePages?: boolean;
      cards?: Array<{ front: string; back: string; hint?: string; source_page?: number | null }>;
    };

    if (!body.folder_id || !Array.isArray(body.cards) || body.cards.length === 0) {
      return NextResponse.json({ error: "بيانات البطاقات غير مكتملة" }, { status: 400 });
    }
    const { error } = await requireParentOwnsFolder(body.folder_id);
    if (error) return error;

    const cards = addStudyCards(body.folder_id, body.cards, {
      replaceSamePages: Boolean(body.replaceSamePages),
    });
    return NextResponse.json(
      {
        cards,
        count: cards.length,
        submitted: body.cards.length,
        skipped: Math.max(0, body.cards.length - cards.length),
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: "تعذر إضافة البطاقات" }, { status: 400 });
  }
}
