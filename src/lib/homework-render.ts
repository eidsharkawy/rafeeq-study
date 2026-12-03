import fs from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { drawAnnotationItems, type HomeworkAnnotations } from "./annotations";
import type { HomeworkImage } from "./homework";
import { resolveMediaFilePath } from "./media-storage";
import { ensureFonts } from "./video-slides";

const MAX_EXPORT_WIDTH = 2000;

/** Page image with the kid's strokes/text drawn on top. */
export async function renderAnnotatedPage(
  img: HomeworkImage,
  index: number,
  ann: HomeworkAnnotations,
  format: "png" | "jpeg" = "png"
): Promise<{ buf: Buffer; width: number; height: number }> {
  const file = resolveMediaFilePath(img.file);
  if (!file) throw new Error("الصورة مش موجودة");
  try {
    ensureFonts();
  } catch {
    // fonts missing: text falls back to the system font
  }
  const image = await loadImage(fs.readFileSync(file));
  const scale = Math.min(1, MAX_EXPORT_WIDTH / image.width);
  const w = Math.round(image.width * scale);
  const h = Math.round(image.height * scale);
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(image, 0, 0, w, h);
  drawAnnotationItems(ctx as unknown as Parameters<typeof drawAnnotationItems>[0], ann.pages[String(index)] || [], w);
  const buf = format === "png" ? canvas.toBuffer("image/png") : canvas.toBuffer("image/jpeg", 88);
  return { buf, width: w, height: h };
}

/** All page images (annotated) in one PDF, one page each. */
export async function renderAnnotatedPdf(images: HomeworkImage[], ann: HomeworkAnnotations): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < images.length; i++) {
    if (images[i].kind !== "page") continue;
    const { buf, width, height } = await renderAnnotatedPage(images[i], i, ann, "jpeg");
    const jpg = await pdf.embedJpg(buf);
    // ~150 dpi so an A4 photo prints at a sensible size
    const pw = (width * 72) / 150;
    const ph = (height * 72) / 150;
    const page = pdf.addPage([pw, ph]);
    page.drawImage(jpg, { x: 0, y: 0, width: pw, height: ph });
  }
  return Buffer.from(await pdf.save());
}
