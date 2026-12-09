import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import { requireParentOwnsChild } from "@/lib/auth";
import { generateContentWithRetry, GeminiQuotaError, getConfiguredApiKeys } from "@/lib/gemini";
import { normalizeProposedQuestions, questionsFromText } from "@/lib/homework-photo-questions";
import { requireQuizParent } from "@/lib/parent-quizzes-access";
import { reserveAiCall } from "@/lib/quotas";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const VISION_MODELS = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

/**
 * Phase 6, step 1: propose questions from a homework photo or pasted text.
 * Proposals only — nothing is saved and nothing reaches the child here.
 * The parent reviews/edits/approves on screen, then POSTs the approved
 * questions to ./approve.
 *
 * Image path: the photo is sent to Google Gemini (the AI service already
 * configured in the app) and processed in memory only; it is never stored
 * on this server. Text path: parsed locally by simple rules, no external
 * service involved.
 */
export async function POST(request: Request) {
  const gate = await requireQuizParent();
  if (gate.error || !gate.parent) return gate.error!;
  const parent = gate.parent;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "ارفع صورة الواجب أو الصق نصه" }, { status: 400 });
  }
  const childId = String(form.get("child_id") || "");
  if (!childId) return NextResponse.json({ error: "اختر الطفل أولًا" }, { status: 400 });
  const own = await requireParentOwnsChild(childId);
  if (own.error) return own.error;
  if (!own.parent || own.parent.id !== parent.id) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const count = Math.max(3, Math.min(15, Math.round(Number(form.get("count")) || 8)));
  const isBoard = String(form.get("kind") || "") === "board";
  const text = String(form.get("text") || "").trim();
  const file = form.get("file");

  // ---- pasted text: local rule-based parser, nothing leaves the server
  if (text) {
    const questions = questionsFromText(text.slice(0, 20000), count);
    if (!questions.length) {
      return NextResponse.json(
        {
          error:
            "ما قدرناش نطلع أسئلة من النص ده. جرّب صيغة أوضح: تعريفات (الفاعل هو...)، أو سؤال واختيارات تحته مع علامة * على الصح، أو «صح أم خطأ: ...» — أو ارفع صورة الواجب.",
          code: "no_questions_from_text",
        },
        { status: 422 }
      );
    }
    return NextResponse.json({ questions, source: "text", extracted_text: text.slice(0, 4000) });
  }

  // ---- image: Gemini vision, in memory only, never stored
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "ارفع صورة صفحة الواجب أو الصق نصها" }, { status: 400 });
  }
  if (!file.type.startsWith("image/")) return NextResponse.json({ error: "لازم تكون صورة" }, { status: 400 });
  if (file.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "الصورة كبيرة قوي، صوّرها تاني بحجم أصغر" }, { status: 400 });

  const mock = ["ok", "1", "true"].includes((process.env.RAFEEQ_AI_MOCK || "").trim().toLowerCase());
  if (!mock && getConfiguredApiKeys().length === 0) {
    return NextResponse.json(
      {
        error:
          "قراءة الصور محتاجة مفتاح Google Gemini (مش مضبوط دلوقتي). ضيفه من إعدادات ولي الأمر، أو الصق نص الواجب بدل الصورة وهنطلع الأسئلة محليًا من غير أي خدمة خارجية.",
        code: "no_ai_key",
      },
      { status: 422 }
    );
  }
  if (!allowRequest(`homework-photo:${parent.id}`, 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "طلبات كتير في وقت قصير. استنى شوية وجرّب تاني." }, { status: 429 });
  }
  if (!mock) {
    const quotaErr = reserveAiCall(parent);
    if (quotaErr) return NextResponse.json({ error: quotaErr }, { status: 429 });
  }

  try {
    let raw: unknown;
    let extracted = "";
    if (mock) {
      extracted = "نص تجريبي: الفاعل هو الاسم المرفوع الذي قام بالفعل.";
      raw = [
        {
          prompt: "ما إعراب كلمة «الطالبُ» في جملة: نجحَ الطالبُ؟",
          options: ["فاعل مرفوع", "مفعول به منصوب", "مبتدأ مرفوع", "خبر مرفوع"],
          correct_index: 0,
          explanation: "الطالب هو من قام بفعل النجاح، فهو فاعل مرفوع.",
          kind: "mcq",
        },
        {
          prompt: "صح أم خطأ: الفاعل يكون منصوبًا دائمًا",
          options: ["صح", "خطأ"],
          correct_index: 1,
          explanation: "الفاعل مرفوع دائمًا.",
          kind: "true_false",
        },
      ];
    } else {
      const data = Buffer.from(await file.arrayBuffer()).toString("base64");
      const { text: out } = await generateContentWithRetry(
        VISION_MODELS[0],
        {
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { mimeType: file.type, data } },
                {
                  text: `دي صورة ${isBoard ? "سبورة فصل مدرسي من درس النهارده" : "صفحة واجب مدرسي"}. اعمل الآتي:
1) extracted_text: انسخ نص ${isBoard ? "السبورة" : "الصفحة"} كما هو باختصار (العناوين والأسئلة والنقاط المهمة).
2) questions: اقترح ${count} سؤال ${isBoard ? "مراجعة لنفس اليوم " : ""}اختيار من متعدد أو صح وخطأ من محتوى ${isBoard ? "السبورة" : "الصفحة"} فقط، مناسب لمستوى ${isBoard ? "الدرس" : "الصفحة"}. كل سؤال: prompt، options (من 2 لـ 4 اختيارات، وللصح والخطأ اكتب ["صح","خطأ"] بالضبط)، correct_index (رقم الاختيار الصحيح بدءًا من 0)، explanation قصير، kind ("mcq" أو "true_false").
ما تخترعش معلومات مش في ${isBoard ? "السبورة" : "الصفحة"}. لو ${isBoard ? "السبورة" : "الصفحة"} مش واضحة أو مش ${isBoard ? "سبورة درس" : "واجب"}، رجّع questions فاضية.`,
                },
              ],
            },
          ],
          config: {
            temperature: 0.3,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                extracted_text: { type: Type.STRING },
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      prompt: { type: Type.STRING },
                      options: { type: Type.ARRAY, items: { type: Type.STRING } },
                      correct_index: { type: Type.INTEGER },
                      explanation: { type: Type.STRING },
                      kind: { type: Type.STRING },
                    },
                    required: ["prompt", "options", "correct_index"],
                  },
                },
              },
              required: ["questions"],
            },
          },
        },
        90000,
        VISION_MODELS
      );
      if (!out) throw new Error("empty");
      const parsed = JSON.parse(out) as { extracted_text?: string; questions?: unknown };
      extracted = String(parsed.extracted_text || "").slice(0, 4000);
      raw = parsed.questions;
    }

    const questions = normalizeProposedQuestions(raw, count);
    if (!questions.length) {
      return NextResponse.json(
        { error: "ما قدرناش نطلع أسئلة من الصورة. صوّر الصفحة كاملة في نور كويس، أو الصق نص الواجب.", code: "no_questions_from_image" },
        { status: 422 }
      );
    }
    return NextResponse.json({ questions, source: "image", extracted_text: extracted });
  } catch (err) {
    const status = err instanceof GeminiQuotaError ? 429 : 500;
    console.error("homework photo propose", status === 429 ? "quota" : err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: status === 429 ? "رصيد الذكاء الاصطناعي خلص مؤقتًا. جرّب بعد شوية أو الصق النص." : "تعذر قراءة الصورة. جرّب تاني أو الصق نص الواجب." },
      { status }
    );
  }
}
