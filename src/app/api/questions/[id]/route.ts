import { NextResponse } from "next/server";
import { requireParentOwnsQuestion } from "@/lib/auth";
import { getDb, normalizePageValue } from "@/lib/db";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { error } = await requireParentOwnsQuestion(id);
  if (error) return error;

  const db = getDb();

  try {
    const body = (await request.json()) as {
      prompt?: string;
      options?: string[];
      correct_answer?: string;
      explanation_ar?: string;
      question_type?: string;
      source_page?: number | null;
    };

    const fields: string[] = [];
    const values: Array<string | number | null> = [];

    if (typeof body.prompt === "string") {
      fields.push("prompt = ?");
      values.push(body.prompt.trim());
    }
    if (Array.isArray(body.options)) {
      fields.push("options_json = ?");
      values.push(JSON.stringify(body.options.map((o) => String(o).trim())));
    }
    if (typeof body.correct_answer === "string") {
      fields.push("correct_answer = ?");
      values.push(body.correct_answer.trim());
    }
    if (typeof body.explanation_ar === "string") {
      fields.push("explanation_ar = ?");
      values.push(body.explanation_ar.trim());
    }
    if (
      body.question_type &&
      ["mcq", "true_false", "fill_blank"].includes(body.question_type)
    ) {
      fields.push("question_type = ?");
      values.push(body.question_type);
    }
    if ("source_page" in body) {
      fields.push("source_page = ?");
      values.push(normalizePageValue(body.source_page));
    }

    if (fields.length > 0) {
      values.push(id);
      db.prepare(`UPDATE questions SET ${fields.join(", ")} WHERE id = ?`).run(...values);
    }

    const row = db.prepare("SELECT * FROM questions WHERE id = ?").get(id);
    if (!row) return NextResponse.json({ error: "السؤال غير موجود" }, { status: 404 });
    return NextResponse.json({ question: row });
  } catch {
    return NextResponse.json({ error: "تعذر تحديث السؤال" }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { error } = await requireParentOwnsQuestion(id);
  if (error) return error;

  const db = getDb();
  const res = db.prepare("DELETE FROM questions WHERE id = ?").run(id);
  if (res.changes === 0) {
    return NextResponse.json({ error: "السؤال غير موجود" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
