import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  effectiveHiddenFolderIds,
  getChildTermState,
  getDb,
  getHiddenBookIds,
  libraryIdForChild,
  parentMayAccessOwner,
} from "./db";
import { isFoundationLibraryId } from "./grades";
import { isTermArchived, normalizeTerm, type Term } from "./term-core";
import { getMediaDir, resolveMediaFilePath } from "./media-storage";
import { clearCoverForBook, coverUrlForBook } from "./book-covers";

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
  /** Grade library the book belongs to ("lib:m2"); '' only for legacy rows before the backfill. */
  library_id: string;
  /** arabic | english | math | science | social | religion | other | '' */
  subject_type: string;
  sha256: string;
  /** library = added on the Library page, source = kept when a PDF was imported as a source, homework = legacy upload */
  origin: string;
  original_name: string;
  /** first | second | general (foundation/general never archived). */
  term: Term;
}

export const MAX_BOOK_BYTES = 120 * 1024 * 1024; // nginx allows 130m
export const PAGE_WIDTHS = { thumb: 200, cover: 360, page: 1600 } as const;
export type PageSize = keyof typeof PAGE_WIDTHS;

export const BOOK_SUBJECTS = ["arabic", "english", "math", "science", "social", "religion", "other"] as const;

export function normalizeBookSubject(raw: unknown): string {
  const v = String(raw || "").trim();
  return (BOOK_SUBJECTS as readonly string[]).includes(v) ? v : "";
}

/** Best-effort subject from a book title (used for the backfill and when no subject is given). */
export function guessBookSubject(title: string): string {
  const t = String(title || "").toLowerCase();
  if (/(english|انجليز|إنجليز)/.test(t)) return "english";
  if (/(math|رياض|حساب)/.test(t)) return "math";
  if (/(science|علوم)/.test(t)) return "science";
  if (/(دراسات|social|تاريخ|جغراف)/.test(t)) return "social";
  if (/(دين|اسلام|إسلام|religion|قرآن|قران|تربية دينية)/.test(t)) return "religion";
  if (/(عرب|arabic|نحو|قراءة|نصوص)/.test(t)) return "arabic";
  return "other";
}

export function newBookId(): string {
  return `bk_${crypto.randomBytes(9).toString("hex")}`;
}

type NewBook = Omit<HomeworkBook, "library_id" | "subject_type" | "sha256" | "origin" | "original_name" | "term"> &
  Partial<Pick<HomeworkBook, "library_id" | "subject_type" | "sha256" | "origin" | "original_name" | "term">>;

export function addBook(b: NewBook) {
  getDb()
    .prepare(
      `INSERT INTO homework_books (id, parent_id, child_id, title, file_path, file_size, page_count, page_offset, created_at, library_id, subject_type, sha256, origin, original_name, term)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      b.id,
      b.parent_id,
      b.child_id,
      b.title,
      b.file_path,
      b.file_size,
      b.page_count,
      b.page_offset,
      b.created_at,
      b.library_id ?? libraryIdForChild(b.child_id) ?? "",
      b.subject_type ?? "",
      b.sha256 ?? "",
      b.origin ?? "library",
      b.original_name ?? "",
      isFoundationLibraryId(b.library_id ?? libraryIdForChild(b.child_id))
        ? "general"
        : normalizeTerm(b.term)
    );
}

export function getBook(id: string): HomeworkBook | null {
  ensureLibraryBackfill();
  const row = getDb().prepare("SELECT * FROM homework_books WHERE id = ?").get(id) as unknown as HomeworkBook | undefined;
  return row || null;
}

/** One-time (per process) idempotent backfill: library id, subject and sha256 for books uploaded before the Library page. */
export function ensureLibraryBackfill() {
  if (globalThis.__rafeeqBooksBackfilled) return;
  globalThis.__rafeeqBooksBackfilled = true;
  try {
    const db = getDb();
    const rows = db
      .prepare("SELECT id, child_id, title, file_path, library_id, subject_type, sha256 FROM homework_books WHERE library_id = '' OR subject_type = '' OR sha256 = ''")
      .all() as unknown as Array<Pick<HomeworkBook, "id" | "child_id" | "title" | "file_path" | "library_id" | "subject_type" | "sha256">>;
    for (const r of rows) {
      const lib = r.library_id || libraryIdForChild(r.child_id) || "";
      const subj = r.subject_type || guessBookSubject(r.title);
      let sha = r.sha256;
      if (!sha) {
        const file = resolveMediaFilePath(r.file_path);
        if (file) {
          try {
            sha = hashFile(file);
          } catch {
            sha = "";
          }
        }
      }
      db.prepare("UPDATE homework_books SET library_id = ?, subject_type = ?, sha256 = ?, original_name = CASE WHEN original_name = '' THEN title ELSE original_name END WHERE id = ?").run(
        lib,
        subj,
        sha,
        r.id
      );
    }
  } catch (err) {
    globalThis.__rafeeqBooksBackfilled = false;
    console.error("library backfill failed:", err instanceof Error ? err.message : err);
  }
}

export function hashFile(file: string): string {
  const h = crypto.createHash("sha256");
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let n = 0;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return h.digest("hex");
}

/** The library (one per grade) a book lives in. */
export function bookLibraryId(book: Pick<HomeworkBook, "library_id" | "child_id">): string | null {
  return book.library_id || libraryIdForChild(book.child_id);
}

/**
 * Textbooks live in the per-grade library: a child sees every book in their
 * grade's library except the ones they unchecked in «اختيار كتبي» — either
 * the PDF itself or the subject book whose cover it is. Parents managing the
 * library pass includeHidden to see everything.
 */
export function listBooks(
  childId: string,
  options?: { includeHidden?: boolean }
): HomeworkBook[] {
  ensureLibraryBackfill();
  const lib = libraryIdForChild(childId);
  const rows = getDb()
    .prepare(
      `SELECT * FROM homework_books
       WHERE (library_id <> '' AND library_id = ?) OR (library_id = '' AND child_id = ?)
       ORDER BY created_at DESC`
    )
    .all(lib || "", childId) as unknown as HomeworkBook[];
  if (options?.includeHidden) return rows;
  const termState = getChildTermState(childId);
  const visibleTerm = rows.filter((b) => !isTermArchived(normalizeTerm(b.term), termState));
  const hiddenBooks = new Set(getHiddenBookIds(childId));
  const hiddenFolders = effectiveHiddenFolderIds(childId);
  const coverHidden = new Set<string>();
  if (hiddenFolders.size > 0) {
    const linked = getDb()
      .prepare(
        `SELECT cover_book_id FROM folders
         WHERE cover_book_id <> '' AND id IN (${[...hiddenFolders].map(() => "?").join(",")})`
      )
      .all(...hiddenFolders) as Array<{ cover_book_id: string }>;
    for (const r of linked) coverHidden.add(r.cover_book_id);
  }
  return visibleTerm.filter((b) => !hiddenBooks.has(b.id) && !coverHidden.has(b.id));
}

export function findBookByHash(libraryId: string, sha256: string): HomeworkBook | null {
  if (!sha256) return null;
  const row = getDb()
    .prepare("SELECT * FROM homework_books WHERE library_id = ? AND sha256 = ? ORDER BY created_at ASC LIMIT 1")
    .get(libraryId, sha256) as unknown as HomeworkBook | undefined;
  return row || null;
}

/** Same-grade check for a book (the book's library equals the child's grade library). */
export function bookVisibleToChild(book: HomeworkBook, childId: string | null | undefined): boolean {
  if (!childId) return false;
  // Unchecked in «اختيار كتبي» (the PDF itself, or its subject book) = not
  // visible to this student, even by direct link. Progress is untouched.
  if (getHiddenBookIds(childId).includes(book.id)) return false;
  // Term-archived book: not visible to this student, even by direct link.
  if (isTermArchived(normalizeTerm(book.term), getChildTermState(childId))) return false;
  const hiddenFolders = effectiveHiddenFolderIds(childId);
  if (hiddenFolders.size > 0) {
    const linked = getDb()
      .prepare(
        `SELECT id FROM folders WHERE cover_book_id = ?
         AND id IN (${[...hiddenFolders].map(() => "?").join(",")}) LIMIT 1`
      )
      .get(book.id, ...hiddenFolders);
    if (linked) return false;
  }
  if (book.child_id === childId) return true;
  const lib = libraryIdForChild(childId);
  return Boolean(lib && bookLibraryId(book) === lib);
}

/** A parent may use a book when they uploaded it, own the system, or have a child in the book's grade library. */
export function bookVisibleToParent(book: HomeworkBook, parentId: string | null | undefined): boolean {
  if (!parentId) return false;
  if (book.parent_id === parentId) return true;
  const lib = bookLibraryId(book);
  return Boolean(lib && parentMayAccessOwner(lib, parentId));
}

export function updateBook(id: string, fields: { title?: string; page_offset?: number; subject_type?: string; term?: Term }) {
  const b = getBook(id);
  if (!b) return;
  getDb()
    .prepare("UPDATE homework_books SET title = ?, page_offset = ?, subject_type = ?, term = ? WHERE id = ?")
    .run(
      (fields.title ?? b.title).slice(0, 120),
      fields.page_offset ?? b.page_offset,
      fields.subject_type !== undefined ? normalizeBookSubject(fields.subject_type) || b.subject_type : b.subject_type,
      isFoundationLibraryId(bookLibraryId(b))
        ? "general"
        : fields.term !== undefined
          ? normalizeTerm(fields.term)
          : normalizeTerm(b.term),
      id
    );
}

function cacheDir(bookId: string): string {
  return path.join(getMediaDir(), "book-cache", bookId.replace(/[^a-zA-Z0-9_-]/g, ""));
}

export function deleteBook(id: string) {
  const b = getBook(id);
  if (!b) return;
  clearCoverForBook(id);
  getDb().prepare("DELETE FROM homework_books WHERE id = ?").run(id);
  const file = resolveMediaFilePath(b.file_path);
  if (file) fs.rmSync(file, { force: true });
  fs.rmSync(cacheDir(id), { recursive: true, force: true });
}

export function toPublicBook(b: HomeworkBook, canManage = false) {
  return {
    id: b.id,
    title: b.title,
    page_count: b.page_count,
    page_offset: b.page_offset,
    size_mb: Math.round((b.file_size / (1024 * 1024)) * 10) / 10,
    created_at: b.created_at,
    subject_type: b.subject_type || "other",
    term: normalizeTerm(b.term),
    cover_url: coverUrlForBook(b.id),
    origin: b.origin,
    can_manage: canManage,
  };
}

/** Parents who uploaded the book (or the owner admin) may rename, re-subject, re-offset or delete it. */
export function canManageBook(b: HomeworkBook, access: { isParent: boolean; isOwner: boolean; parentId: string | null }): boolean {
  return access.isParent && (access.isOwner || b.parent_id === access.parentId);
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
  var __rafeeqBooksBackfilled: boolean | undefined;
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
  // v2 cache names: lighter cover/thumb renders replace the old heavier files
  const cached = path.join(dir, `${pageNumber}-${size}-v2.jpg`);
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
    const jpg = canvas.toBuffer("image/jpeg", size === "thumb" ? 62 : size === "cover" ? 72 : 85);
    page.cleanup();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${cached}.tmp`, jpg);
    fs.renameSync(`${cached}.tmp`, cached);
    return jpg;
  });
}

/** Extract (render + disk-cache) a book's cover right after upload; best effort, never throws. */
export function warmBookCover(book: HomeworkBook): void {
  if (book.page_count < 1) return;
  void renderBookPage(book, 1, "cover").catch(() => undefined);
}
