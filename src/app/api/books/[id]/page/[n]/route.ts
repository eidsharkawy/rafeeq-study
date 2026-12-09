import { renderBookPage, type PageSize } from "@/lib/homework-books";
import { json, loadBook } from "@/lib/homework-server";
import { allowRequest } from "@/lib/rate-limit";

/** Lazily rendered (and disk-cached) page image. n = PDF page number; ?size=thumb|cover|page */
export async function GET(request: Request, ctx: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await ctx.params;
  const loaded = await loadBook(request, id);
  if (loaded.error) return loaded.error;
  const rawSize = new URL(request.url).searchParams.get("size");
  const size: PageSize = rawSize === "page" ? "page" : rawSize === "cover" ? "cover" : "thumb";
  const pageNo = Math.round(Number(n));
  if (!allowRequest(`book-page:${loaded.access.childId}`, 600, 60 * 60 * 1000)) {
    return json({ error: "استنى شوية" }, 429);
  }
  try {
    const jpg = await renderBookPage(loaded.book, pageNo, size);
    // Page images never change for a given book/page/size: long private
    // cache + ETag so repeat views are a tiny 304 instead of the image.
    const etag = `"${loaded.book.id}-${pageNo}-${size}-v2-${jpg.length}"`;
    if (request.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "private, max-age=2592000, immutable" } });
    }
    return new Response(new Uint8Array(jpg), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=2592000, immutable",
        ETag: etag,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("book page render failed:", err instanceof Error ? err.message : err);
    return json({ error: "معرفناش نعرض الصفحة دي" }, 404);
  }
}
