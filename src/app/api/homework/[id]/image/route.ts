import fs from "node:fs";
import { json, loadSession } from "@/lib/homework-server";
import { resolveMediaFilePath } from "@/lib/media-storage";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const loaded = await loadSession(request, id);
  if (loaded.error) return loaded.error;
  const i = Math.round(Number(new URL(request.url).searchParams.get("i")));
  const img = Number.isInteger(i) ? loaded.session.images[i] : undefined;
  const full = img ? resolveMediaFilePath(img.file) : null;
  if (!img || !full) return json({ error: "الصورة مش موجودة" }, 404);
  return new Response(new Uint8Array(fs.readFileSync(full)), {
    headers: {
      "Content-Type": img.mime,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
