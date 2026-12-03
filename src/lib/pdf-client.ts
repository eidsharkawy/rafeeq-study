"use client";

import { PDFDocument } from "pdf-lib";

const pdfDocCache = new WeakMap<File, Promise<PDFDocument>>();

function loadCachedPdf(file: File): Promise<PDFDocument> {
  const existing = pdfDocCache.get(file);
  if (existing) return existing;
  const promise = file
    .arrayBuffer()
    .then((bytes) => PDFDocument.load(bytes, { ignoreEncryption: true }))
    .catch((err) => {
      pdfDocCache.delete(file);
      throw err;
    });
  pdfDocCache.set(file, promise);
  return promise;
}

export async function inspectPdf(file: File): Promise<{ pageCount: number; sizeMB: number }> {
  const pdf = await loadCachedPdf(file);
  return {
    pageCount: pdf.getPageCount(),
    sizeMB: Number((file.size / (1024 * 1024)).toFixed(2)),
  };
}

export async function slicePdfPages(
  file: File,
  startPage: number,
  endPage: number
): Promise<File> {
  const srcDoc = await loadCachedPdf(file);
  const totalPages = srcDoc.getPageCount();

  const safeStart = Math.max(1, Math.min(startPage, totalPages));
  const safeEnd = Math.max(safeStart, Math.min(endPage, totalPages));

  const indices: number[] = [];
  for (let p = safeStart; p <= safeEnd; p++) {
    indices.push(p - 1);
  }

  const outDoc = await PDFDocument.create();
  const copiedPages = await outDoc.copyPages(srcDoc, indices);
  for (const page of copiedPages) {
    outDoc.addPage(page);
  }

  const outBytes = await outDoc.save();
  const slicedName = `${file.name.replace(/\.pdf$/i, "")}_p${safeStart}-${safeEnd}.pdf`;
  return new File([new Uint8Array(outBytes)], slicedName, { type: "application/pdf" });
}

export async function sliceSpecificPages(
  file: File,
  pageNumbers1Based: number[],
  suffix = "toc"
): Promise<File> {
  const srcDoc = await loadCachedPdf(file);
  const totalPages = srcDoc.getPageCount();

  const seen = new Set<number>();
  const indices: number[] = [];
  for (const p of pageNumbers1Based) {
    const clamped = Math.max(1, Math.min(Math.round(p), totalPages));
    const idx = clamped - 1;
    if (!seen.has(idx)) {
      seen.add(idx);
      indices.push(idx);
    }
  }

  const outDoc = await PDFDocument.create();
  const copiedPages = await outDoc.copyPages(srcDoc, indices);
  for (const page of copiedPages) {
    outDoc.addPage(page);
  }

  const outBytes = await outDoc.save();
  const slicedName = `${file.name.replace(/\.pdf$/i, "")}_${suffix}.pdf`;
  return new File([new Uint8Array(outBytes)], slicedName, { type: "application/pdf" });
}

export function buildPageChunks(
  startPage: number,
  endPage: number,
  chunkSize = 10
): Array<{ start: number; end: number }> {
  const safeSize = Math.max(1, Math.min(15, Math.round(chunkSize)));
  const safeStart = Math.max(1, Math.round(startPage));
  const safeEnd = Math.max(safeStart, Math.round(endPage));
  const chunks: Array<{ start: number; end: number }> = [];
  for (let p = safeStart; p <= safeEnd; p += safeSize) {
    chunks.push({
      start: p,
      end: Math.min(safeEnd, p + safeSize - 1),
    });
  }
  return chunks;
}

export async function compressImageFile(file: File, maxDim = 1600): Promise<File> {
  if (!file.type.startsWith("image/")) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const { width, height } = img;
      const scale = Math.min(1, maxDim / Math.max(width, height));
      const targetW = Math.round(width * scale);
      const targetH = Math.round(height * scale);

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const outName = file.name.replace(/\.\w+$/, ".jpg");
          resolve(new File([blob], outName, { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.85
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}
