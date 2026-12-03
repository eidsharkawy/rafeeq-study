import { json, loadSession } from "@/lib/homework-server";
import { renderAnnotatedPage, renderAnnotatedPdf } from "@/lib/homework-render";
import { allowRequest } from "@/lib/rate-limit";

/** Download the page(s) with the kid's writing: ?format=png&i=N (one page) or ?format=pdf (all pages). */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const loaded = await loadSession(request, id);
  if (loaded.error) return loaded.error;
  const { session } = loaded;
  if (!allowRequest(`hw-export:${session.child_id}`, 120, 60 * 60 * 1000)) {
    return json({ error: "استنى شوية وجرب تاني" }, 429);
  }
  const url = new URL(request.url);
  const inline = url.searchParams.get("inline") === "1";
  const base = `homework-${session.created_at.slice(0, 10)}`;
  const disposition = (name: string) => `${inline ? "inline" : "attachment"}; filename="${name}"`;
  try {
    if (url.searchParams.get("format") === "pdf") {
      if (!session.images.some((i) => i.kind === "page")) return json({ error: "مفيش صفحات" }, 404);
      const pdf = await renderAnnotatedPdf(session.images, session.annotations);
      return new Response(new Uint8Array(pdf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": disposition(`${base}.pdf`), "Cache-Control": "no-store" },
      });
    }
    const i = Math.round(Number(url.searchParams.get("i") || 0));
    const img = Number.isInteger(i) ? session.images[i] : undefined;
    if (!img || img.kind !== "page") return json({ error: "الصفحة مش موجودة" }, 404);
    const { buf } = await renderAnnotatedPage(img, i, session.annotations, "png");
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": disposition(`${base}-page${i + 1}.png`),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("homework export failed:", err instanceof Error ? err.message : err);
    return json({ error: "معرفناش نجهّز الملف" }, 500);
  }
}
