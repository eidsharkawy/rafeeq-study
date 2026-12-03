import { NextResponse } from "next/server";
import { requireParentOwnsWord } from "@/lib/auth";
import { getDb, normalizePageValue } from "@/lib/db";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { error } = await requireParentOwnsWord(id);
  if (error) return error;

  const db = getDb();
  const existing = db.prepare("SELECT * FROM vocab_words WHERE id = ?").get(id);
  if (!existing) {
    return NextResponse.json({ error: "الكلمة غير موجودة" }, { status: 404 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const allowed = [
      "word",
      "meaning_ar",
      "phonetic_ar",
      "syllables",
      "part_of_speech",
      "example_en",
      "example_ar",
      "emoji",
      "difficulty",
    ];
    const fields: string[] = [];
    const values: Array<string | number | null> = [];

    for (const key of allowed) {
      if (body[key] !== undefined) {
        fields.push(`${key} = ?`);
        values.push(key === "difficulty" ? Number(body[key]) : String(body[key]).trim());
      }
    }

    if ("source_page" in body) {
      fields.push("source_page = ?");
      values.push(normalizePageValue(body.source_page));
    }

    if (fields.length > 0) {
      values.push(id);
      db.prepare(`UPDATE vocab_words SET ${fields.join(", ")} WHERE id = ?`).run(...values);
    }

    const word = db.prepare("SELECT * FROM vocab_words WHERE id = ?").get(id);
    return NextResponse.json({ word });
  } catch {
    return NextResponse.json({ error: "تعذر تحديث الكلمة" }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { error } = await requireParentOwnsWord(id);
  if (error) return error;

  const db = getDb();
  const result = db.prepare("DELETE FROM vocab_words WHERE id = ?").run(id);
  if (result.changes === 0) {
    return NextResponse.json({ error: "الكلمة غير موجودة" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
