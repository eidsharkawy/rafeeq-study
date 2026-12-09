import { getDb, invalidateFoldersCache } from "./db";

/**
 * Book covers for subject folders.
 *
 * A subject folder created by the smart PDF splitter carries the source file
 * name in its description ("مقسم تلقائياً من <file>.pdf") and the original PDF
 * is kept in homework_books (original_name = that file name, same grade
 * library). The cover is simply page 1 of that book, rendered lazily and
 * disk-cached by renderBookPage (size "cover"); here we only store which book
 * a folder's cover comes from (folders.cover_book_id, '' = no cover, the UI
 * falls back to the subject icon).
 */

export interface CoverBookCandidate {
  id: string;
  title: string;
  original_name: string;
  library_id: string;
  subject_type: string;
}

export interface CoverFolderCandidate {
  id: string;
  child_id: string;
  subject_type: string;
  description: string;
}

const SPLIT_PREFIX = "مقسم تلقائياً من ";

/** Source PDF file name recorded on a split subject folder, or "" when absent. */
export function sourceFileNameFromDescription(description: string): string {
  const d = String(description || "").trim();
  if (!d.startsWith(SPLIT_PREFIX)) return "";
  return d.slice(SPLIT_PREFIX.length).trim();
}

/** "سلاح التلميذ - علوم - 4 ابتدائي.pdf" and its title form compare equal. */
export function normalizeBookName(name: string): string {
  return String(name || "")
    .trim()
    .replace(/^.*[\\/]/, "")
    .replace(/\.pdf$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Lesson source names look like "<file>.pdf (ص 10-20)"; strip the page range. */
export function sourceNameToFileName(sourceName: string): string {
  return String(sourceName || "").replace(/\s*\(ص[^)]*\)\s*$/, "").trim();
}

function subjectBonus(folderSubject: string, bookSubject: string): number {
  if (!bookSubject) return 0;
  if (folderSubject === bookSubject) return 20;
  // Religion books land in an arabic/other folder; english books sometimes in other.
  if (bookSubject === "religion" && (folderSubject === "arabic" || folderSubject === "other")) return 15;
  if (folderSubject === "other") return 5;
  return 0;
}

/**
 * Pick the kept PDF that a subject folder was split from. A name match is
 * required (description file name or a lesson source name); same grade library
 * and same subject break ties. Returns null when nothing matches, so the card
 * keeps its icon instead of showing a wrong cover.
 */
export function matchCoverBook(
  folder: CoverFolderCandidate,
  books: CoverBookCandidate[],
  extraSourceNames: string[] = []
): CoverBookCandidate | null {
  const wanted = new Set<string>();
  const fromDescription = sourceFileNameFromDescription(folder.description);
  if (fromDescription) wanted.add(normalizeBookName(fromDescription));
  for (const s of extraSourceNames) {
    const f = sourceNameToFileName(s);
    if (f) wanted.add(normalizeBookName(f));
  }
  wanted.delete("");
  if (wanted.size === 0) return null;

  let best: CoverBookCandidate | null = null;
  let bestScore = 0;
  for (const book of books) {
    let score = 0;
    if (wanted.has(normalizeBookName(book.original_name))) score += 100;
    else if (wanted.has(normalizeBookName(book.title))) score += 80;
    else continue;
    if (book.library_id && book.library_id === folder.child_id) score += 30;
    score += subjectBonus(folder.subject_type, book.subject_type);
    if (score > bestScore) {
      best = book;
      bestScore = score;
    }
  }
  return best;
}

export function coverUrlForBook(bookId: string): string {
  return `/api/books/${encodeURIComponent(bookId)}/page/1?size=cover`;
}

declare global {
  var __rafeeqCoversBackfilled: boolean | undefined;
}

/**
 * One-time (per process) idempotent backfill: link every subject folder that
 * was split from a kept PDF to that book, and clear links to deleted books.
 * Only writes folders.cover_book_id; content and progress are untouched.
 * Returns how many folders gained a cover (0 on later calls in the process).
 */
export function ensureFolderCoverBackfill(): number {
  if (globalThis.__rafeeqCoversBackfilled) return 0;
  globalThis.__rafeeqCoversBackfilled = true;
  try {
    const db = getDb();
    db.prepare(
      "UPDATE folders SET cover_book_id = '' WHERE cover_book_id <> '' AND cover_book_id NOT IN (SELECT id FROM homework_books)"
    ).run();

    const folders = db
      .prepare(
        "SELECT id, child_id, subject_type, description FROM folders WHERE kind = 'subject' AND cover_book_id = ''"
      )
      .all() as unknown as CoverFolderCandidate[];
    if (folders.length === 0) return 0;
    const books = db
      .prepare("SELECT id, title, original_name, library_id, subject_type FROM homework_books")
      .all() as unknown as CoverBookCandidate[];
    if (books.length === 0) return 0;

    // Lesson sources of descendant units also carry the source file name.
    const tree = db
      .prepare("SELECT id, parent_id, kind FROM folders")
      .all() as unknown as Array<{ id: string; parent_id: string | null; kind: string }>;
    const byId = new Map(tree.map((f) => [f.id, f]));
    const subjectOf = (folderId: string): string | null => {
      let cur = byId.get(folderId);
      const guard = new Set<string>();
      while (cur && !guard.has(cur.id)) {
        guard.add(cur.id);
        if (cur.kind === "subject") return cur.id;
        cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
      }
      return null;
    };
    const sourceRows = db
      .prepare("SELECT folder_id, source_name FROM lesson_sources WHERE source_type = 'pdf'")
      .all() as unknown as Array<{ folder_id: string; source_name: string }>;
    const sourcesBySubject = new Map<string, string[]>();
    for (const r of sourceRows) {
      const subjectId = subjectOf(r.folder_id);
      if (!subjectId) continue;
      const list = sourcesBySubject.get(subjectId) || [];
      list.push(r.source_name);
      sourcesBySubject.set(subjectId, list);
    }

    const update = db.prepare("UPDATE folders SET cover_book_id = ? WHERE id = ? AND cover_book_id = ''");
    let linked = 0;
    for (const folder of folders) {
      const book = matchCoverBook(folder, books, sourcesBySubject.get(folder.id) || []);
      if (book) linked += Number(update.run(book.id, folder.id).changes || 0);
    }
    if (linked > 0) { invalidateFoldersCache(); console.log(`book covers: linked ${linked} subject folder(s) to their book cover`); }
    return linked;
  } catch (err) {
    globalThis.__rafeeqCoversBackfilled = false;
    console.error("book cover backfill failed:", err instanceof Error ? err.message : err);
    return 0;
  }
}

/**
 * Link a kept PDF as the cover of the subject folder it was imported into
 * (walking up from a unit/lesson folder to its subject). The newest import
 * wins. Returns the subject folder id, or null when there is none.
 */
export function linkBookCoverToFolder(folderId: string, bookId: string): string | null {
  if (!folderId || !bookId) return null;
  try {
    const db = getDb();
    let current = db
      .prepare("SELECT id, parent_id, kind FROM folders WHERE id = ?")
      .get(folderId) as { id: string; parent_id: string | null; kind: string } | undefined;
    const guard = new Set<string>();
    while (current && !guard.has(current.id)) {
      guard.add(current.id);
      if (current.kind === "subject") {
        db.prepare("UPDATE folders SET cover_book_id = ? WHERE id = ?").run(bookId, current.id);
        invalidateFoldersCache();
        return current.id;
      }
      if (!current.parent_id) return null;
      current = db
        .prepare("SELECT id, parent_id, kind FROM folders WHERE id = ?")
        .get(current.parent_id) as typeof current;
    }
    return null;
  } catch (err) {
    console.error("book cover link failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

/** A deleted book must not leave a broken cover behind. */
export function clearCoverForBook(bookId: string) {
  try {
    getDb().prepare("UPDATE folders SET cover_book_id = '' WHERE cover_book_id = ?").run(bookId);
    invalidateFoldersCache();
  } catch {
    // cover_book_id column arrives with the schema migration; never block a delete
  }
}
