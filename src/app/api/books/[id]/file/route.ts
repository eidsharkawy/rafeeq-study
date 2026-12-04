import fs from "node:fs";
import { Readable } from "node:stream";
import { json, loadBook } from "@/lib/homework-server";
import { resolveMediaFilePath } from "@/lib/media-storage";
import { allowRequest } from "@/lib/rate-limit";

/** The original PDF of a library book (viewer or download). Same auth as the page images; supports Range. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const loaded = await loadBook(request, id);
  if (loaded.error) return loaded.error;
  if (!allowRequest(`book-file:${loaded.access.childId}`, 120, 60 * 60 * 1000)) {
    return json({ error: "استنى شوية" }, 429);
  }
  const file = resolveMediaFilePath(loaded.book.file_path);
  if (!file) return json({ error: "ملف الكتاب مش موجود" }, 404);
  const size = fs.statSync(file).size;
  const download = new URL(request.url).searchParams.get("download") === "1";
  const safeName = `${loaded.book.title.replace(/[\\/:*?"<>|\r\n]+/g, " ").trim() || "book"}.pdf`;
  const headers: Record<string, string> = {
    "Content-Type": "application/pdf",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(safeName)}`,
  };
  let start = 0;
  let end = size - 1;
  let status = 200;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else {
      start = Math.max(0, size - Number(range[2]));
    }
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  const stream = Readable.toWeb(fs.createReadStream(file, { start, end })) as unknown as ReadableStream;
  return new Response(stream, { status, headers });
}
