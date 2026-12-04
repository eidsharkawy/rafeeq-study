import { deleteBook, getBook, toPublicBook, updateBook } from "@/lib/homework-books";
import { json, loadBook } from "@/lib/homework-server";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await loadBook(request, id);
  if (loaded.error) return loaded.error;
  if (!loaded.access.isParent) return json({ error: "التعديل لولي الأمر بس" }, 403);
  if (loaded.book.parent_id !== loaded.access.parentId && !loaded.access.isOwner) {
    return json({ error: "الكتاب ده رفعه ولي أمر تاني، تقدر تستخدمه بس" }, 403);
  }
  const body = (await request.json().catch(() => ({}))) as { title?: unknown; page_offset?: unknown };
  updateBook(id, {
    title: typeof body.title === "string" && body.title.trim() ? body.title.trim() : undefined,
    page_offset:
      body.page_offset === undefined ? undefined : Math.max(-50, Math.min(500, Math.round(Number(body.page_offset)) || 0)),
  });
  return json({ book: toPublicBook(getBook(id)!) });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await loadBook(request, id);
  if (loaded.error) return loaded.error;
  if (!loaded.access.isParent) return json({ error: "الحذف لولي الأمر بس" }, 403);
  if (loaded.book.parent_id !== loaded.access.parentId && !loaded.access.isOwner) {
    return json({ error: "الكتاب ده رفعه ولي أمر تاني، تقدر تستخدمه بس" }, 403);
  }
  deleteBook(id);
  return json({ ok: true });
}
