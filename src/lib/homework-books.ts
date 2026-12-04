import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb, libraryIdForChild } from "./db";
import { gradeLibraryId } from "./grades";
import { getMediaDir, resolveMediaFilePath } from "./media-storage";

export interface HomeworkBook {
  id: string;
  parent_id: string;
  child_id: string;
  title: string;
  file_path: string;
  file_size: number;
  page_count: number;
  page_offset: number;
  created_at: string;
}

export const MAX_BOOK_BYTES = 120 * 1024 * 1024; // nginx allows 130m
export const PAGE_WIDTHS = { thumb: 240, page: 1600 } as const;
export type PageSize = keyof typeof PAGE_WIDTHS;

export function newBookId(): string {
  return `bk_${crypto.randomBytes(9).toString("hex")}`;
}

export function addBook(b: HomeworkBook) {
  getDb()
    .prepare(
      `INSERT INTO homework_books (id, parent_id, child_id, title, file_path, file_size, page_count, page_offset, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(b.id, b.parent_id, b.child_id, b.title, b.file_path, b.file_size, b.page_count, b.page_offset, b.created_at);
}

export function getBook(id: string): HomeworkBook | null {
  const row = getDb().prepare("SELECT * FROM homework_books WHERE id = ?").get(id) as unknown as HomeworkBook | undefined;
  return row || null;
}

/** Textbooks are shared by grade: a child sees every book uploaded for any student in the same grade. */
export function listBooks(childId: string): HomeworkBook[] {
  const lib = libraryIdForChild(childId);
  const rows = getDb()
    .prepare(
      `SELECT b.*, c.grade_level AS owner_grade FROM homework_books b
       LEFT JOIN children c ON c.id = b.child_id
       ORDER BY b.created_at DESC`
    )
    .all() as unknown as Array<HomeworkBook & { owner_grade: string | null }>;
  return rows
    .filter((b) => b.child_id === childId || (lib && b.owner_grade != null && gradeLibraryId(b.owner_grade) === lib))
    .map(({ owner_grade: _g, ...b }) => b as HomeworkBook);
}

/** Same-grade check for a book (the uploader's grade library equals the child's). */
export function bookVisibleToChild(book: HomeworkBook, childId: string | null | undefined): boolean {
  if (!childId) return false;
  if (book.child_id === childId) return true;
  const lib = libraryIdForChild(childId);
  return Boolean(lib && libraryIdForChild(book.child_id) === lib);
}

export function updateBook(id: string, fields: { title?: string; page_offset?: number }) {
  const b = getBook(id);
  if (!b) return;
  getDb()
    .prepare("UPDATE homework_books SET title = ?, page_offset = ? WHERE id = ?")
    .run((fields.title ?? b.title).slice(0, 120), fields.page_offset ?? b.page_offset, id);
}

function cacheDir(bookId: string): string {
  return path.join(getMediaDir(), "book-cache", bookId.replace(/[^a-zA-Z0-9_-]/g, ""));
}

export function deleteBook(id: string) {
  const b = getBook(id);
  if (!b) return;
  getDb().prepare("DELETE FROM homework_books WHERE id = ?").run(id);
  const file = resolveMediaFilePath(b.file_path);
  if (file) fs.rmSync(file, { force: true });
  fs.rmSync(cacheDir(id), { recursive: true, force: true });
}

export function toPublicBook(b: HomeworkBook) {
  return {
    id: b.id,
    title: b.title,
    page_count: b.page_count,
    page_offset: b.page_offset,
    size_mb: Math.round((b.file_size / (1024 * 1024)) * 10) / 10,
    created_at: b.created_at,
  };
}

// ---------- PDF rendering (pdfjs-dist + @napi-rs/canvas, pure JS + the existing canvas binary) ----------

type PdfDoc = {
  numPages: number;
  getPage(n: number): Promise<{
    getViewport(o: { scale: number }): { width: number; height: number };
    render(o: unknown): { promise: Promise<void> };
    cleanup(): void;
  }>;
  canvasFactory: { create(w: number, h: number): { canvas: { toBuffer(t: string, q?: number): Buffer }; context: unknown } };
  destroy(): Promise<void>;
};

declare global {
  var __rafeeqPdfDocs: Map<string, { doc: Promise<PdfDoc>; used: number }> | undefined;
  var __rafeeqRenderQueue: Promise<unknown> | undefined;
  var __rafeeqPdfSweep: ReturnType<typeof setInterval> | undefined;
}

async function loadPdfjs() {
  return await import("pdfjs-dist/legacy/build/pdf.mjs");
}

async function openPdf(filePath: string): Promise<PdfDoc> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(fs.readFileSync(filePath));
  const task = pdfjs.getDocument({ data, disableFontFace: true, verbosity: 0 });
  const doc = (await task.promise) as unknown as PdfDoc;
  // pdf.js v6: the loading task owns the worker; destroying it frees the document.
  doc.destroy = () => task.destroy();
  return doc;
}

/** Count pages of an uploaded PDF (throws if it is not a readable PDF). */
export async function countPdfPages(filePath: string): Promise<number> {
  const doc = await openPdf(filePath);
  try {
    return doc.numPages;
  } finally {
    await doc.destroy();
  }
}

/** Keep at most 2 open books in memory, dropped after 3 idle minutes (big scanned PDFs are ~50MB). */
function getDoc(book: HomeworkBook): Promise<PdfDoc> {
  const map = (globalThis.__rafeeqPdfDocs ??= new Map());
  const hit = map.get(book.id);
  if (hit) {
    hit.used = Date.now();
    return hit.doc;
  }
  const file = resolveMediaFilePath(book.file_path);
  if (!file) return Promise.reject(new Error("ملف الكتاب مش موجود"));
  const doc = openPdf(file);
  map.set(book.id, { doc, used: Date.now() });
  doc.catch(() => map.delete(book.id));
  while (map.size > 2) {
    const oldest = [...map.entries()].sort((a, b) => a[1].used - b[1].used)[0];
    map.delete(oldest[0]);
    oldest[1].doc.then((d: PdfDoc) => d.destroy()).catch(() => undefined);
  }
  if (!globalThis.__rafeeqPdfSweep) {
    globalThis.__rafeeqPdfSweep = setInterval(() => {
      const m = globalThis.__rafeeqPdfDocs;
      if (!m) return;
      for (const [k, v] of m) {
        if (Date.now() - v.used > 3 * 60 * 1000) {
          m.delete(k);
          v.doc.then((d: PdfDoc) => d.destroy()).catch(() => undefined);
        }
      }
    }, 60 * 1000);
    globalThis.__rafeeqPdfSweep.unref?.();
  }
  return doc;
}

/** Serialise renders (one at a time) so a page of thumbnails can't spike memory. */
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const prev = globalThis.__rafeeqRenderQueue ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(job);
  globalThis.__rafeeqRenderQueue = next.catch(() => undefined);
  return next;
}

/** Render one book page to JPEG, cached on disk (lazy: only pages someone actually opens). */
export async function renderBookPage(book: HomeworkBook, pageNumber: number, size: PageSize): Promise<Buffer> {
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > book.page_count) {
    throw new Error("رقم الصفحة مش موجود في الكتاب");
  }
  const dir = cacheDir(book.id);
  const cached = path.join(dir, `${pageNumber}-${size}.jpg`);
  if (fs.existsSync(cached)) return fs.readFileSync(cached);

  return enqueue(async () => {
    if (fs.existsSync(cached)) return fs.readFileSync(cached);
    const doc = await getDoc(book);
    const page = await doc.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(4, PAGE_WIDTHS[size] / base.width);
    const vp = page.getViewport({ scale });
    const { canvas, context } = doc.canvasFactory.create(Math.ceil(vp.width), Math.ceil(vp.height));
    const ctx = context as { fillStyle: string; fillRect(x: number, y: number, w: number, h: number): void };
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, Math.ceil(vp.width), Math.ceil(vp.height));
    await page.render({ canvasContext: context, viewport: vp, canvas }).promise;
    const jpg = canvas.toBuffer("image/jpeg", size === "thumb" ? 70 : 85);
    page.cleanup();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${cached}.tmp`, jpg);
    fs.renameSync(`${cached}.tmp`, cached);
    return jpg;
  });
}
