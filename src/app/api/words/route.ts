import { NextResponse } from "next/server";
import { requireChildAccess, requireFolderAccess } from "@/lib/auth";
import { requireMayAddSources } from "@/lib/source-access";
import {
  addVocabWords,
  contentOwnerIdsForChild,
  getDb,
  getWeakWords,
  getWordsByFolder,
  hiddenFolderExclusion,
  searchStudyContent,
  wordsWithProgressSql,
} from "@/lib/db";
import { enqueueForVerification } from "@/lib/content-verify";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folderId = searchParams.get("folderId");
  const weakOnly = searchParams.get("weakOnly") === "true";
  const q = (searchParams.get("q") || "").trim();

  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;

  if (q.length > 0) {
    const result = searchStudyContent(q, childId, 30);
    return NextResponse.json(result);
  }

  if (weakOnly) {
    return NextResponse.json({ words: getWeakWords(100, childId) });
  }

  if (folderId) {
    const folderCheck = await requireFolderAccess(folderId, request);
    if (folderCheck.error) return folderCheck.error;
    return NextResponse.json({ words: getWordsByFolder(folderId, true, undefined, childId) });
  }

  const db = getDb();
  const owners = contentOwnerIdsForChild(childId);
  const hidden = hiddenFolderExclusion(childId, "w.folder_id");
  const words = db
    .prepare(
      `SELECT w.* FROM ${wordsWithProgressSql()} w
       JOIN folders f ON w.folder_id = f.id
       WHERE f.child_id IN (${owners.map(() => "?").join(",")})${hidden.clause}
       ORDER BY w.created_at DESC`
    )
    .all(childId, ...owners, ...hidden.params);
  return NextResponse.json({ words });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      folder_id?: string;
      replaceSamePages?: boolean;
      words?: Array<{
        word: string;
        meaning_ar: string;
        phonetic_ar?: string;
        syllables?: string;
        part_of_speech?: string;
        example_en?: string;
        example_ar?: string;
        emoji?: string;
        difficulty?: number;
        source_page?: number | null;
      }>;
    };

    if (!body.folder_id) {
      return NextResponse.json({ error: "معرف المجلد مطلوب" }, { status: 400 });
    }
    const { error } = await requireMayAddSources(body.folder_id, request);
    if (error) return error;

    if (!Array.isArray(body.words) || body.words.length === 0) {
      return NextResponse.json({ error: "أدخل كلمة واحدة على الأقل" }, { status: 400 });
    }

    const created = addVocabWords(body.folder_id, body.words, {
      replaceSamePages: Boolean(body.replaceSamePages),
    });
    enqueueForVerification("vocab_words", created.map((w) => w.id));
    return NextResponse.json(
      {
        words: created,
        count: created.length,
        submitted: body.words.length,
        skipped: Math.max(0, body.words.length - created.length),
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر إضافة الكلمات" },
      { status: 400 }
    );
  }
}
