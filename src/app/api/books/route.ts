import { requireChildAccess } from "@/lib/auth";
import { getFolderOwnerChildId, getFolderSubjectType, libraryIdForChild } from "@/lib/db";
import { isLibraryOwnerId } from "@/lib/grades";
import {
  addBook,
  canManageBook,
  countPdfPages,
  findBookByHash,
  guessBookSubject,
  hashFile,
  listBooks,
  MAX_BOOK_BYTES,
  newBookId,
  normalizeBookSubject,
  toPublicBook,
  warmBookCover,
} from "@/lib/homework-books";
import { linkBookCoverToFolder } from "@/lib/book-covers";
import { normalizeBookName } from "@/lib/book-selection-core";
import { normalizeTerm } from "@/lib/term-core";
import { getDb } from "@/lib/db";
import { requireMayAddSources } from "@/lib/source-access";
import type { ParentAccount } from "@/lib/types";
import { json, ownerParentForChild } from "@/lib/homework-server";
import { finalizeTempFile, removeTempFile, streamBodyToTempFile, UploadTooLargeError } from "@/lib/media-storage";
import { mediaQuotaError } from "@/lib/quotas";
import { allowRequest } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return json({ books: listBooks(access.childId!, { includeHidden: access.isParent }).map((b) => toPublicBook(b, canManageBook(b, access))) });
}

/** Upload a whole textbook PDF (raw body, streamed to disk). Query: title, offset. */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const url = new URL(request.url);
  // A PDF imported as a lesson source passes its folder: the original goes to that folder's grade library, same subject.
  const folderId = (url.searchParams.get("folderId") || "").trim();
  let parent: ParentAccount | null = ownerParentForChild(childId);
  let libraryId = libraryIdForChild(childId) || "";
  let subject = normalizeBookSubject(url.searchParams.get("subject"));
  if (folderId) {
    const gate = await requireMayAddSources(folderId, request);
    if (gate.error) return gate.error;
    parent = gate.parent;
    const owner = getFolderOwnerChildId(folderId);
    libraryId = (owner && isLibraryOwnerId(owner) ? owner : libraryIdForChild(owner)) || libraryId;
    subject = subject || normalizeBookSubject(getFolderSubjectType(folderId));
  }
  if (!parent) return json({ error: "غير مصرح" }, 403);
  if (!libraryId) return json({ error: "حدد الصف الدراسي الأول" }, 400);
  if (!allowRequest(`book-up:${childId}`, 10, 60 * 60 * 1000)) {
    return json({ error: "رفعت كتب كتير، استنى شوية" }, 429);
  }
  const title = (url.searchParams.get("title") || "").trim().slice(0, 120) || "كتاب";
  // Direct library upload: a second book for the same subject is saved as
  // its own book, but needs a distinct title so students can tell books
  // apart in «اختيار كتبي». (Source imports with folderId keep the original
  // file name and follow their subject book's checkbox instead.)
  if (!folderId) {
    const siblings = getDb()
      .prepare("SELECT title FROM homework_books WHERE library_id = ? AND subject_type = ?")
      .all(libraryId, subject || guessBookSubject(title)) as Array<{ title: string }>;
    const dupe = siblings.find((b) => normalizeBookName(b.title) === normalizeBookName(title));
    if (dupe) {
      return json(
        {
          error: `فيه كتاب موجود بنفس الاسم «${dupe.title}». الكتاب الجديد هيتحفظ لوحده، بس اديله اسم مميز زي «${title} — اسم السلسلة» عشان الطالب يميزه في اختيار كتبي.`,
        },
        409
      );
    }
  }
  const offset = Math.max(-50, Math.min(500, Math.round(Number(url.searchParams.get("offset") || 0)) || 0));
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_BOOK_BYTES) return json({ error: "الكتاب أكبر من 120 ميجابايت" }, 413);
  if (declared > 0) {
    const q = mediaQuotaError(parent, declared);
    if (q) return json({ error: q }, 413);
  }
  if (!request.body) return json({ error: "اختار ملف PDF" }, 400);

  const id = newBookId();
  let temp: { tempPath: string; finalName: string; bytes: number; head: Buffer };
  try {
    temp = await streamBodyToTempFile(request.body, id, "pdf", MAX_BOOK_BYTES);
  } catch (err) {
    if (err instanceof UploadTooLargeError) return json({ error: "الكتاب أكبر من 120 ميجابايت" }, 413);
    return json({ error: "الرفع اتقطع، جرّب تاني" }, 400);
  }
  if (temp.head.subarray(0, 5).toString("latin1") !== "%PDF-") {
    removeTempFile(temp.tempPath);
    return json({ error: "الملف لازم يكون PDF" }, 415);
  }
  const quotaErr = mediaQuotaError(parent, temp.bytes);
  if (quotaErr) {
    removeTempFile(temp.tempPath);
    return json({ error: quotaErr }, 413);
  }
  let pages = 0;
  try {
    pages = await countPdfPages(temp.tempPath);
  } catch (err) {
    console.error("book pdf open failed:", err instanceof Error ? err.message : err);
    removeTempFile(temp.tempPath);
    return json({ error: "معرفناش نفتح ملف الـ PDF ده" }, 422);
  }
  if (pages < 1) {
    removeTempFile(temp.tempPath);
    return json({ error: "الملف مفيهوش صفحات" }, 422);
  }
  const sha256 = hashFile(temp.tempPath);
  const dup = findBookByHash(libraryId, sha256);
  if (dup) {
    removeTempFile(temp.tempPath);
    if (folderId) linkBookCoverToFolder(folderId, dup.id);
    warmBookCover(dup);
    return json({ book: toPublicBook(dup, canManageBook(dup, access)), duplicate: true }, 200);
  }
  finalizeTempFile(temp.tempPath, temp.finalName);
  const book = {
    id,
    parent_id: parent.id,
    child_id: childId,
    title,
    file_path: temp.finalName,
    file_size: temp.bytes,
    page_count: pages,
    page_offset: offset,
    created_at: new Date().toISOString(),
    library_id: libraryId,
    subject_type: subject || guessBookSubject(title),
    sha256,
    origin: folderId ? "source" : "library",
    // Term: explicit ?term= wins; a source PDF inherits its subject's term.
    term: url.searchParams.get("term")
      ? normalizeTerm(url.searchParams.get("term"))
      : folderId
        ? normalizeTerm(
            (getDb().prepare("SELECT term FROM folders WHERE id = ?").get(folderId) as { term?: string } | undefined)?.term
          )
        : normalizeTerm(null),
    original_name: (url.searchParams.get("name") || title).slice(0, 200),
  };
  addBook(book);
  // A PDF imported into a subject becomes that subject card's cover (page 1).
  if (folderId) linkBookCoverToFolder(folderId, book.id);
  warmBookCover(book as never);
  return json({ book: toPublicBook({ ...book } as never, canManageBook({ ...book } as never, access)) }, 201);
}
