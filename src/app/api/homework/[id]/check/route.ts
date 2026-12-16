import { hasAnnotations } from "@/lib/annotations";
import type { InlineFileInput } from "@/lib/gemini";
import { finishHomeworkSession, saveHomeworkSession, scoreFromItems, toPublicSession } from "@/lib/homework";
import { renderAnnotatedPage } from "@/lib/homework-render";
import { checkAnswers, homeworkAiError } from "@/lib/homework-ai";
import {
  aiAvailable,
  gradeForChild,
  imagesAsInline,
  json,
  loadSession,
  MAX_ANSWER_IMAGES,
  ownerParentForChild,
  readImageFiles,
  storeImages,
} from "@/lib/homework-server";
import { reserveAiCall } from "@/lib/quotas";
import { allowRequest } from "@/lib/rate-limit";

/** "صحّحلي": save typed answers (+ optional answer photos), then grade them (1 AI call). */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const loaded = await loadSession(request, id);
  if (loaded.error) return loaded.error;
  const { session } = loaded;
  if (session.status !== "ready") return json({ error: "الواجب ده مش جاهز للتصحيح" }, 409);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "طلب غير صالح" }, 400);
  }

  try {
    const raw = JSON.parse(String(form.get("answers") || "{}")) as Record<string, unknown>;
    const next: Record<string, string> = {};
    for (let i = 0; i < session.questions.length; i++) {
      const v = String(raw[String(i)] ?? "").slice(0, 2000);
      if (v.trim()) next[String(i)] = v;
    }
    session.answers = next;
  } catch {
    return json({ error: "الإجابات مش مقروءة" }, 400);
  }

  const parent = ownerParentForChild(session.child_id);
  if (!parent) return json({ error: "غير مصرح" }, 403);

  const existingAnswers = session.images.filter((i) => i.kind === "answer").length;
  const { files, error: fileErr } = await readImageFiles(
    form.getAll("answerImages"),
    Math.max(0, MAX_ANSWER_IMAGES - existingAnswers)
  );
  if (fileErr) return json({ error: fileErr }, 400);
  if (files.length) {
    const { images, error: storeErr } = storeImages(parent, session.id, session.images.length, files, "answer");
    if (storeErr) return json({ error: storeErr }, 413);
    session.images.push(...images);
  }
  saveHomeworkSession(session);

  const answerImages = session.images.filter((i) => i.kind === "answer");
  const useAnnotations = String(form.get("useAnnotations") || "") === "1" && hasAnnotations(session.annotations);
  if (Object.keys(session.answers).length === 0 && answerImages.length === 0 && !useAnnotations) {
    return json({ error: "اكتب إجاباتك أو صوّر ورقة الحل الأول ✍️" }, 400);
  }
  if (!aiAvailable()) return json({ error: "الذكاء الاصطناعي مش متاح دلوقتي" }, 503);
  if (!allowRequest(`hw-ai:${session.child_id}`, 60, 60 * 60 * 1000)) {
    return json({ error: "استنى شوية وجرب تاني" }, 429);
  }
  const quotaErr = reserveAiCall(parent);
  if (quotaErr) return json({ error: quotaErr, quota: true }, 429);

  try {
    // The kid's writing on the page itself, rendered onto the page image (not stored).
    const annotated: InlineFileInput[] = [];
    if (useAnnotations) {
      for (let i = 0; i < session.images.length; i++) {
        const img = session.images[i];
        if (img.kind !== "page" || !(session.annotations.pages[String(i)] || []).length) continue;
        const { buf } = await renderAnnotatedPage(img, i, session.annotations, "jpeg");
        annotated.push({ mimeType: "image/jpeg", dataBase64: buf.toString("base64"), name: `annotated-${i}.jpg` });
      }
    }
    const out = await checkAnswers({
      questions: session.questions,
      answers: session.answers,
      annotatedPages: annotated,
      answerImages: imagesAsInline(answerImages),
      gradeLevel: gradeForChild(session.child_id),
    });
    const { score, correct } = scoreFromItems(out.items, session.questions.length);
    session.result = { items: out.items, summary: out.summary, correct };
    session.score = score;
    session.total = session.questions.length;
    session.status = "done";
    const xp_earned = finishHomeworkSession(session);
    return json({ session: toPublicSession(session), xp_earned });
  } catch (err) {
    const e = homeworkAiError(err);
    return json(
      { error: e.message, quota: e.quota, session: toPublicSession(session) },
      e.status
    );
  }
}
