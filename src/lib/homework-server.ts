import crypto from "node:crypto";
import fs from "node:fs";
import { NextResponse } from "next/server";
import { requireChildAccess, type ChildAccessContext } from "./auth";
import { getChildById, getChildOwnerParentId, getParentById } from "./db";
import { getConfiguredApiKeys, type InlineFileInput } from "./gemini";
import { getHomeworkSession, saveHomeworkSession, type HomeworkImage, type HomeworkSession } from "./homework";
import { extractHomework, homeworkAiError } from "./homework-ai";
import { bookVisibleToChild, bookVisibleToParent, getBook, type HomeworkBook } from "./homework-books";
import { resolveMediaFilePath, saveMediaBuffer } from "./media-storage";
import { mediaQuotaError, reserveAiCall } from "./quotas";
import type { ParentAccount } from "./types";

export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
export const MAX_PAGE_IMAGES = 4;
export const MAX_ANSWER_IMAGES = 3;

const EXT_MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** Real image type from magic bytes (the claimed type is ignored). */
export function detectImage(buf: Buffer): "jpg" | "png" | "webp" | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  return null;
}

export function aiAvailable(): boolean {
  return Boolean(process.env.RAFEEQ_AI_MOCK) || getConfiguredApiKeys().length > 0;
}

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status });
}

/** Read image files from a form field, validate them, and return buffers (nothing written yet). */
export async function readImageFiles(
  items: FormDataEntryValue[],
  max: number
): Promise<{ files: Array<{ buf: Buffer; ext: "jpg" | "png" | "webp" }>; error?: string }> {
  const files: Array<{ buf: Buffer; ext: "jpg" | "png" | "webp" }> = [];
  const real = items.filter((i): i is File => i instanceof File && i.size > 0);
  if (real.length > max) return { files, error: `أقصى عدد صور ${max}` };
  for (const f of real) {
    if (f.size > MAX_IMAGE_BYTES) return { files, error: "الصورة كبيرة قوي، صوّرها تاني أو اختار صورة أصغر" };
    const buf = Buffer.from(await f.arrayBuffer());
    const ext = detectImage(buf);
    if (!ext) return { files, error: "الملف لازم يكون صورة (JPG أو PNG أو WEBP)" };
    files.push({ buf, ext });
  }
  return { files };
}

/** Store validated images under the media dir (counted in the parent's media quota). */
export function storeImages(
  parent: Pick<ParentAccount, "id" | "role">,
  sessionId: string,
  startIndex: number,
  files: Array<{ buf: Buffer; ext: "jpg" | "png" | "webp" }>,
  kind: HomeworkImage["kind"]
): { images: HomeworkImage[]; error?: string } {
  const incoming = files.reduce((s, f) => s + f.buf.length, 0);
  const quotaErr = mediaQuotaError(parent, incoming);
  if (quotaErr) return { images: [], error: quotaErr };
  const images: HomeworkImage[] = files.map((f, i) => {
    const name = `${sessionId}_${startIndex + i}_${crypto.randomBytes(3).toString("hex")}`;
    const file = saveMediaBuffer(name, f.ext, f.buf);
    return { file, mime: EXT_MIME[f.ext], bytes: f.buf.length, kind };
  });
  return { images };
}

export function imagesAsInline(images: HomeworkImage[]): InlineFileInput[] {
  const out: InlineFileInput[] = [];
  for (const img of images) {
    const p = resolveMediaFilePath(img.file);
    if (!p) continue;
    out.push({ mimeType: img.mime, dataBase64: fs.readFileSync(p).toString("base64"), name: img.file });
  }
  return out;
}

export function ownerParentForChild(childId: string): ParentAccount | null {
  const pid = getChildOwnerParentId(childId);
  return pid ? getParentById(pid) : null;
}

export function gradeForChild(childId: string): string {
  return getChildById(childId)?.grade_level || "";
}

/** Load a session the caller may access: the kid who owns it, or that kid's parent. */
export async function loadSession(
  request: Request,
  id: string
): Promise<{ session: HomeworkSession; access: ChildAccessContext; error: null } | { error: NextResponse }> {
  const { access, error } = await requireChildAccess(request);
  if (error) return { error };
  const session = id ? getHomeworkSession(id) : null;
  const allowed =
    session &&
    ((access.isStudent && session.child_id === access.childId) ||
      (access.isParent && session.parent_id === access.parentId));
  if (!session || !allowed) return { error: json({ error: "الواجب ده مش موجود" }, 404) };
  return { session, access, error: null };
}

/** Shared by create + retry: extract questions from the page photos (1 AI call). */
export async function runExtraction(session: HomeworkSession, parent: ParentAccount) {
  if (!aiAvailable()) return { aiError: "الذكاء الاصطناعي مش متاح دلوقتي، كلّم بابا أو ماما." };
  const quotaErr = reserveAiCall(parent);
  if (quotaErr) return { aiError: quotaErr };
  try {
    const pages = session.images.filter((i) => i.kind === "page");
    const out = await extractHomework({ images: imagesAsInline(pages), gradeLevel: gradeForChild(session.child_id) });
    if (out.questions.length === 0) {
      return { aiError: out.problem || "معرفتش ألاقي أسئلة في الصورة 🤔 صوّر الصفحة تاني في نور كويس." };
    }
    if (!session.title.includes("•")) session.title = out.title; // book pages keep "كتاب • صفحة N"
    session.subject = out.subject;
    session.questions = out.questions;
    session.status = "ready";
    saveHomeworkSession(session);
    return {};
  } catch (err) {
    const e = homeworkAiError(err);
    return { aiError: e.message, quota: e.quota };
  }
}

/** A book the caller may use: the kid it belongs to, or that kid's parent. */
export async function loadBook(
  request: Request,
  id: string
): Promise<{ book: HomeworkBook; access: ChildAccessContext; error: null } | { error: NextResponse }> {
  const { access, error } = await requireChildAccess(request);
  if (error) return { error };
  const book = id ? getBook(id) : null;
  const allowed =
    book &&
    ((access.isStudent && bookVisibleToChild(book, access.childId)) ||
      (access.isParent && (bookVisibleToParent(book, access.parentId) || bookVisibleToChild(book, access.childId))));
  if (!book || !allowed) return { error: json({ error: "الكتاب ده مش موجود" }, 404) };
  return { book, access, error: null };
}
