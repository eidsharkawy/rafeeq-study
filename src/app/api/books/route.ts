import { requireChildAccess } from "@/lib/auth";
import { addBook, countPdfPages, listBooks, MAX_BOOK_BYTES, newBookId, toPublicBook } from "@/lib/homework-books";
import { json, ownerParentForChild } from "@/lib/homework-server";
import { finalizeTempFile, removeTempFile, streamBodyToTempFile, UploadTooLargeError } from "@/lib/media-storage";
import { mediaQuotaError } from "@/lib/quotas";
import { allowRequest } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return json({ books: listBooks(access.childId!).map(toPublicBook) });
}

/** Upload a whole textbook PDF (raw body, streamed to disk). Query: title, offset. */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const parent = ownerParentForChild(childId);
  if (!parent) return json({ error: "غير مصرح" }, 403);
  if (!allowRequest(`book-up:${childId}`, 10, 60 * 60 * 1000)) {
    return json({ error: "رفعت كتب كتير، استنى شوية" }, 429);
  }
  const url = new URL(request.url);
  const title = (url.searchParams.get("title") || "").trim().slice(0, 120) || "كتاب";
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
  };
  addBook(book);
  return json({ book: toPublicBook(book) }, 201);
}
