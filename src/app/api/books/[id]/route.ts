import { canManageBook, deleteBook, getBook, normalizeBookSubject, toPublicBook, updateBook } from "@/lib/homework-books";
import { json, loadBook } from "@/lib/homework-server";
import { normalizeTerm } from "@/lib/term-core";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await loadBook(request, id);
  if (loaded.error) return loaded.error;
  if (!loaded.access.isParent) return json({ error: "التعديل لولي الأمر بس" }, 403);
  if (!canManageBook(loaded.book, loaded.access)) {
    return json({ error: "الكتاب ده رفعه ولي أمر تاني، تقدر تستخدمه بس" }, 403);
  }
  const body = (await request.json().catch(() => ({}))) as { title?: unknown; page_offset?: unknown; subject_type?: unknown; term?: unknown };
  updateBook(id, {
    title: typeof body.title === "string" && body.title.trim() ? body.title.trim() : undefined,
    page_offset:
      body.page_offset === undefined ? undefined : Math.max(-50, Math.min(500, Math.round(Number(body.page_offset)) || 0)),
    subject_type: body.subject_type === undefined ? undefined : normalizeBookSubject(body.subject_type),
    term: body.term === undefined ? undefined : normalizeTerm(body.term),
  });
  return json({ book: toPublicBook(getBook(id)!, true) });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await loadBook(request, id);
  if (loaded.error) return loaded.error;
  if (!loaded.access.isParent) return json({ error: "الحذف لولي الأمر بس" }, 403);
  if (!canManageBook(loaded.book, loaded.access)) {
    return json({ error: "الكتاب ده رفعه ولي أمر تاني، تقدر تستخدمه بس" }, 403);
  }
  deleteBook(id);
  return json({ ok: true });
}
