import { NextResponse } from "next/server";
import { requireParentOwnsCard } from "@/lib/auth";
import { getDb, normalizePageValue } from "@/lib/db";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { error } = await requireParentOwnsCard(id);
  if (error) return error;

  const db = getDb();
  try {
    const body = (await request.json()) as {
      front?: string;
      back?: string;
      hint?: string;
      source_page?: number | null;
    };
    const fields: string[] = [];
    const values: Array<string | number | null> = [];
    if (typeof body.front === "string") {
      fields.push("front = ?");
      values.push(body.front.trim());
    }
    if (typeof body.back === "string") {
      fields.push("back = ?");
      values.push(body.back.trim());
    }
    if (typeof body.hint === "string") {
      fields.push("hint = ?");
      values.push(body.hint.trim());
    }
    if ("source_page" in body) {
      fields.push("source_page = ?");
      values.push(normalizePageValue(body.source_page));
    }
    if (fields.length > 0) {
      values.push(id);
      db.prepare(`UPDATE study_cards SET ${fields.join(", ")} WHERE id = ?`).run(...values);
    }
    const card = db.prepare("SELECT * FROM study_cards WHERE id = ?").get(id);
    if (!card) return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
    return NextResponse.json({ card });
  } catch {
    return NextResponse.json({ error: "تعذر تعديل البطاقة" }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { error } = await requireParentOwnsCard(id);
  if (error) return error;

  const db = getDb();
  const res = db.prepare("DELETE FROM study_cards WHERE id = ?").run(id);
  if (res.changes === 0) {
    return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
