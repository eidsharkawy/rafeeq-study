import { requireChildAccess } from "@/lib/auth";
import {
  createHomeworkSession,
  listHomeworkSessions,
  newHomeworkId,
  saveHomeworkSession,
  toListItem,
  toPublicSession,
} from "@/lib/homework";
import {
  json,
  loadBook,
  MAX_PAGE_IMAGES,
  ownerParentForChild,
  readImageFiles,
  runExtraction,
  storeImages,
} from "@/lib/homework-server";
import { bookVisibleToChild, renderBookPage } from "@/lib/homework-books";
import { allowRequest } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return json({ sessions: listHomeworkSessions(access.childId!).map(toListItem) });
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const parent = ownerParentForChild(childId);
  if (!parent) return json({ error: "غير مصرح" }, 403);
  if (!allowRequest(`hw-new:${childId}`, 20, 60 * 60 * 1000)) {
    return json({ error: "رفعت واجبات كتير، استنى شوية وجرب تاني" }, 429);
  }

  let files: Array<{ buf: Buffer; ext: "jpg" | "png" | "webp" }> = [];
  let bookTitle = "";
  if ((request.headers.get("content-type") || "").includes("application/json")) {
    // "من الكتاب": render the chosen pages of a saved book and use them like photos.
    const body = (await request.json().catch(() => ({}))) as { bookId?: unknown; pages?: unknown };
    const loaded = await loadBook(request, String(body.bookId || ""));
    if (loaded.error) return loaded.error;
    if (!bookVisibleToChild(loaded.book, childId)) return json({ error: "الكتاب ده مش موجود" }, 404);
    const pages = [...new Set((Array.isArray(body.pages) ? body.pages : []).map((n) => Math.round(Number(n))))].filter(
      (n) => Number.isInteger(n) && n >= 1 && n <= loaded.book.page_count
    );
    if (pages.length === 0) return json({ error: "اختار صفحة من الكتاب" }, 400);
    if (pages.length > MAX_PAGE_IMAGES) return json({ error: `أقصى حاجة ${MAX_PAGE_IMAGES} صفحات` }, 400);
    try {
      for (const n of pages.sort((a, b) => a - b)) files.push({ buf: await renderBookPage(loaded.book, n, "page"), ext: "jpg" });
    } catch {
      return json({ error: "معرفناش نجهّز صفحات الكتاب، جرّب تاني" }, 500);
    }
    const printed = pages.map((n) => n - loaded.book.page_offset);
    bookTitle = `${loaded.book.title} • صفحة ${printed.length > 1 ? `${printed[0]}–${printed[printed.length - 1]}` : printed[0]}`;
  } else {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return json({ error: "معرفناش نقرأ الصور، جرّب تاني" }, 400);
    }
    const read = await readImageFiles(form.getAll("images"), MAX_PAGE_IMAGES);
    if (read.error) return json({ error: read.error }, 400);
    files = read.files;
  }
  if (files.length === 0) return json({ error: "صوّر صفحة الواجب الأول" }, 400);

  const id = newHomeworkId();
  const { images, error: storeErr } = storeImages(parent, id, 0, files, "page");
  if (storeErr) return json({ error: storeErr }, 413);
  const session = createHomeworkSession({ id, childId, parentId: parent.id, images });
  if (bookTitle) {
    session.title = bookTitle;
    saveHomeworkSession(session);
  }

  const { aiError, quota } = await runExtraction(session, parent);
  return json({ session: toPublicSession(session), aiError: aiError || null, quota: Boolean(quota) }, 201);
}
