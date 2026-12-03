import { requireChildAccess } from "@/lib/auth";
import {
  createHomeworkSession,
  listHomeworkSessions,
  newHomeworkId,
  toListItem,
  toPublicSession,
} from "@/lib/homework";
import {
  json,
  MAX_PAGE_IMAGES,
  ownerParentForChild,
  readImageFiles,
  runExtraction,
  storeImages,
} from "@/lib/homework-server";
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

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "معرفناش نقرأ الصور، جرّب تاني" }, 400);
  }
  const { files, error: fileErr } = await readImageFiles(form.getAll("images"), MAX_PAGE_IMAGES);
  if (fileErr) return json({ error: fileErr }, 400);
  if (files.length === 0) return json({ error: "صوّر صفحة الواجب الأول" }, 400);

  const id = newHomeworkId();
  const { images, error: storeErr } = storeImages(parent, id, 0, files, "page");
  if (storeErr) return json({ error: storeErr }, 413);
  const session = createHomeworkSession({ id, childId, parentId: parent.id, images });

  const { aiError, quota } = await runExtraction(session, parent);
  return json({ session: toPublicSession(session), aiError: aiError || null, quota: Boolean(quota) }, 201);
}
