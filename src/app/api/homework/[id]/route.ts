import { MAX_ANNOTATION_BYTES, sanitizeAnnotations } from "@/lib/annotations";
import { deleteMediaFiles } from "@/lib/media-storage";
import {
  deleteHomeworkSession,
  finishHomeworkSession,
  saveHomeworkAnnotations,
  saveHomeworkSession,
  scoreFromItems,
  toPublicSession,
  type HomeworkResultItem,
} from "@/lib/homework";
import { guideTurn, homeworkAiError } from "@/lib/homework-ai";
import { aiAvailable, gradeForChild, json, loadSession, ownerParentForChild, runExtraction } from "@/lib/homework-server";
import { reserveAiCall } from "@/lib/quotas";
import { allowRequest } from "@/lib/rate-limit";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await loadSession(request, id);
  if (loaded.error) return loaded.error;
  return json({ session: toPublicSession(loaded.session, {
      full: loaded.access.isParent && new URL(request.url).searchParams.get("full") === "1",
    }) });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await loadSession(request, id);
  if (loaded.error) return loaded.error;
  if (!loaded.access.isParent) return json({ error: "الحذف لولي الأمر بس" }, 403);
  deleteMediaFiles(deleteHomeworkSession(id));
  return json({ ok: true });
}

export async function POST(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await loadSession(request, id);
  if (loaded.error) return loaded.error;
  const { session } = loaded;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "طلب غير صالح" }, 400);
  }
  const action = String(body.action || "");
  const index = Math.round(Number(body.index));
  const validIndex = Number.isInteger(index) && index >= 0 && index < session.questions.length;
  const respond = (extra: Record<string, unknown> = {}) =>
    json({ session: toPublicSession(session), ...extra });

  if (action === "annotations") {
    // Autosave of the writing on the page (allowed even after grading).
    const ann = sanitizeAnnotations(body.annotations, session.images.length);
    for (const key of Object.keys(ann.pages)) {
      if (session.images[Number(key)]?.kind !== "page") delete ann.pages[key];
    }
    if (JSON.stringify(ann).length > MAX_ANNOTATION_BYTES) {
      return json({ error: "الكتابة على الصفحة كبيرة قوي، امسح شوية" }, 413);
    }
    saveHomeworkAnnotations(session.id, ann);
    return json({ ok: true });
  }

  if (session.status === "done" && action !== "extract") {
    return json({ error: "الواجب ده خلص واتصحح ✅" }, 409);
  }

  switch (action) {
    case "extract": {
      if (session.status !== "new") return respond();
      const parent = ownerParentForChild(session.child_id);
      if (!parent) return json({ error: "غير مصرح" }, 403);
      if (!allowRequest(`hw-ai:${session.child_id}`, 60, 60 * 60 * 1000)) {
        return json({ error: "استنى شوية وجرب تاني" }, 429);
      }
      const { aiError, quota } = await runExtraction(session, parent);
      return respond({ aiError: aiError || null, quota: Boolean(quota) });
    }

    case "mode": {
      const mode = body.mode === "guided" || body.mode === "solo" ? body.mode : null;
      if (!mode || session.status !== "ready") return json({ error: "اختيار غير صالح" }, 400);
      session.mode = mode;
      saveHomeworkSession(session);
      return respond();
    }

    case "hint": {
      if (!validIndex) return json({ error: "سؤال غير موجود" }, 400);
      const key = String(index);
      const q = session.questions[index];
      const shown = session.chat.hints[key] || 0;
      if (shown >= q.hints.length) return json({ error: "خلصت التلميحات للسؤال ده 🙂" }, 409);
      session.chat.hints[key] = shown + 1;
      session.hints_used += 1;
      saveHomeworkSession(session);
      return respond();
    }

    case "reveal": {
      if (!validIndex) return json({ error: "سؤال غير موجود" }, 400);
      if (!session.chat.revealed.includes(index)) {
        session.chat.revealed.push(index);
        session.solutions_shown += 1;
        saveHomeworkSession(session);
      }
      return respond();
    }

    case "answers": {
      const raw = (body.answers || {}) as Record<string, unknown>;
      const next: Record<string, string> = {};
      for (let i = 0; i < session.questions.length; i++) {
        const v = String(raw[String(i)] ?? "").slice(0, 2000);
        if (v.trim()) next[String(i)] = v;
      }
      session.answers = next;
      saveHomeworkSession(session);
      return respond();
    }

    case "guide": {
      if (!validIndex) return json({ error: "سؤال غير موجود" }, 400);
      const message = String(body.message || "").trim().slice(0, 800);
      const key = String(index);
      const thread = session.chat.threads[key] || [];
      if (!message && thread.length > 0) return json({ error: "اكتب محاولتك الأول ✍️" }, 400);
      if (thread.length >= 40) return json({ error: "المحادثة طولت، اضغط «وريني الحل» أو كمّل السؤال اللي بعده" }, 409);
      if (!aiAvailable()) return json({ error: "الذكاء الاصطناعي مش متاح دلوقتي" }, 503);
      if (!allowRequest(`hw-ai:${session.child_id}`, 60, 60 * 60 * 1000)) {
        return json({ error: "استنى شوية وجرب تاني" }, 429);
      }
      const parent = ownerParentForChild(session.child_id);
      if (!parent) return json({ error: "غير مصرح" }, 403);
      const quotaErr = reserveAiCall(parent);
      if (quotaErr) return json({ error: quotaErr, quota: true }, 429);
      try {
        const out = await guideTurn({
          question: session.questions[index],
          thread,
          kidMessage: message,
          gradeLevel: gradeForChild(session.child_id),
        });
        if (message) thread.push({ role: "kid", text: message });
        thread.push({ role: "rafeeq", text: out.reply });
        session.chat.threads[key] = thread;
        if (out.solved && !session.chat.solved.includes(index)) session.chat.solved.push(index);
        saveHomeworkSession(session);
        return respond();
      } catch (err) {
        const e = homeworkAiError(err);
        return json({ error: e.message, quota: e.quota }, e.status);
      }
    }

    case "finish": {
      // Guided mode wrap-up: solved alone = correct, saw the solution = partial (no AI call).
      if (session.status !== "ready" || session.mode !== "guided") return json({ error: "اختيار غير صالح" }, 400);
      const items: HomeworkResultItem[] = session.questions.map((_, i) => {
        const solved = session.chat.solved.includes(i);
        const revealed = session.chat.revealed.includes(i);
        if (solved && !revealed) return { index: i, verdict: "correct", feedback: "حليته بنفسك مع رفيق 👏" };
        if (solved || revealed) return { index: i, verdict: "partial", feedback: "شفت الحل، راجعه تاني لوحدك بكرة" };
        return { index: i, verdict: "wrong", feedback: "لسه ما خلصناهوش، نرجع له المرة الجاية" };
      });
      const { score, correct } = scoreFromItems(items, session.questions.length);
      session.result = {
        items,
        correct,
        summary:
          correct === session.questions.length
            ? "حليت كل الأسئلة بنفسك! بطل 🌟"
            : "شغل حلو! الأسئلة اللي شفت حلها جرّبها تاني لوحدك علشان تثبت.",
      };
      session.score = score;
      session.total = session.questions.length;
      session.status = "done";
      const xp_earned = finishHomeworkSession(session);
      return respond({ xp_earned });
    }

    default:
      return json({ error: "طلب غير معروف" }, 400);
  }
}
