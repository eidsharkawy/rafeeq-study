import { Type } from "@google/genai";
import { GeminiQuotaError, generateContentWithRetry, getExtractModel, type InlineFileInput } from "./gemini";
import type {
  ChatTurn,
  HomeworkQuestion,
  HomeworkResultItem,
  HomeworkSubject,
  QuestionKind,
  Verdict,
} from "./homework";

const SUBJECTS: HomeworkSubject[] = ["arabic", "english", "math", "science", "social", "religion", "other"];
const KINDS: QuestionKind[] = ["mcq", "fill", "short", "math", "essay", "other"];
const VERDICTS: Verdict[] = ["correct", "partial", "wrong"];

export const MAX_HOMEWORK_QUESTIONS = 25;

/** Local test stub: RAFEEQ_AI_MOCK=1 returns canned answers, RAFEEQ_AI_MOCK=quota simulates exhausted keys. */
function mockMode(): "" | "ok" | "quota" {
  const v = (process.env.RAFEEQ_AI_MOCK || "").trim().toLowerCase();
  if (v === "quota") return "quota";
  if (v === "1" || v === "true") return "ok";
  return "";
}

function mockQuota(): never {
  const retryAt = Date.now() + 5 * 60 * 60 * 1000;
  throw new GeminiQuotaError("mock quota", retryAt);
}

const AUDIENCE = (grade: string) =>
  `الطالب طفل عربي${grade ? ` في ${grade}` : " في المرحلة الابتدائية أو الإعدادية"}. كلّمه بالعامية المصرية البسيطة، بجمل قصيرة ولطيفة ومشجّعة. ` +
  `لو السؤال إنجليزي سيب الكلمات والجمل الإنجليزية زي ما هي بالإنجليزي، واشرح بالعربي. لو رياضيات اكتب الأرقام والعمليات بوضوح (مثلاً 12 × 3 = 36).`;

function clip(s: unknown, n: number): string {
  return String(s ?? "").trim().slice(0, n);
}

function parseJsonText<T>(text: string | undefined): T {
  if (!text) throw new Error("لم يرجع الذكاء الاصطناعي نتيجة");
  return JSON.parse(text) as T;
}

export interface ExtractedHomework {
  title: string;
  subject: HomeworkSubject;
  questions: HomeworkQuestion[];
  problem: string;
}

export async function extractHomework(params: {
  images: InlineFileInput[];
  gradeLevel: string;
}): Promise<ExtractedHomework> {
  const mock = mockMode();
  if (mock === "quota") mockQuota();
  if (mock === "ok") return mockExtract();

  const prompt = `أنت مدرس خصوصي شاطر وصبور. الصور المرفقة صفحة (أو صفحات) واجب مدرسي.
${AUDIENCE(params.gradeLevel)}

المطلوب:
1) استخرج كل أسئلة الواجب بالترتيب، وانسخ نص كل سؤال بلغته الأصلية (عربي أو إنجليزي) بدقة. لو السؤال فيه بنود (أ، ب، ج / a, b, c) خلّي كل بند سؤال لوحده ومعاه السياق اللازم.
2) لكل سؤال: نوعه (mcq اختيار من متعدد، fill أكمل، short إجابة قصيرة، math مسألة حسابية، essay تعبير/فقرة، other)، والاختيارات لو موجودة.
3) لكل سؤال حلّه الصحيح: خطوات حل قصيرة مناسبة لسن الطفل (2 إلى 5 خطوات) والإجابة النهائية.
4) لكل سؤال تلميحين متدرجين بالعربي: الأول تلميح صغير جداً يوجّه التفكير من غير ما يقول الإجابة، والتاني أوضح شوية لكن برضه من غير الإجابة النهائية.
5) عنوان قصير للواجب (مثلاً "واجب رياضيات: الضرب") والمادة.
لو الصورة مش واضحة أو مفيهاش أسئلة، رجّع questions فاضية واكتب السبب في problem بالعامية بلطف.
أقصى عدد أسئلة ${MAX_HOMEWORK_QUESTIONS}.`;

  const { text } = await generateContentWithRetry(
    getExtractModel(),
    {
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            ...params.images.map((f) => ({ inlineData: { mimeType: f.mimeType, data: f.dataBase64 } })),
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            subject: { type: Type.STRING, enum: SUBJECTS },
            problem: { type: Type.STRING },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  text: { type: Type.STRING },
                  kind: { type: Type.STRING, enum: KINDS },
                  choices: { type: Type.ARRAY, items: { type: Type.STRING } },
                  solution_steps: { type: Type.ARRAY, items: { type: Type.STRING } },
                  final_answer: { type: Type.STRING },
                  hints: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ["text", "kind", "solution_steps", "final_answer", "hints"],
              },
            },
          },
          required: ["title", "subject", "questions"],
        },
      },
    },
    60000
  );
  const parsed = parseJsonText<{
    title?: string;
    subject?: string;
    problem?: string;
    questions?: Array<Partial<HomeworkQuestion>>;
  }>(text);
  return normalizeExtract(parsed);
}

function normalizeExtract(parsed: {
  title?: string;
  subject?: string;
  problem?: string;
  questions?: Array<Partial<HomeworkQuestion>>;
}): ExtractedHomework {
  const subject = SUBJECTS.includes(parsed.subject as HomeworkSubject) ? (parsed.subject as HomeworkSubject) : "other";
  const questions = (parsed.questions || [])
    .filter((q) => clip(q.text, 2000))
    .slice(0, MAX_HOMEWORK_QUESTIONS)
    .map((q) => ({
      text: clip(q.text, 2000),
      kind: KINDS.includes(q.kind as QuestionKind) ? (q.kind as QuestionKind) : "other",
      choices: (q.choices || []).map((c) => clip(c, 300)).filter(Boolean).slice(0, 8),
      solution_steps: (q.solution_steps || []).map((c) => clip(c, 600)).filter(Boolean).slice(0, 8),
      final_answer: clip(q.final_answer, 1500),
      hints: (q.hints || []).map((c) => clip(c, 400)).filter(Boolean).slice(0, 3),
    }));
  return {
    title: clip(parsed.title, 120) || "واجب جديد",
    subject,
    questions,
    problem: clip(parsed.problem, 300),
  };
}

export interface GuideReply {
  reply: string;
  solved: boolean;
}

/** One Socratic tutoring turn: a small step + a question back to the kid, never the whole answer. */
export async function guideTurn(params: {
  question: HomeworkQuestion;
  thread: ChatTurn[];
  kidMessage: string;
  gradeLevel: string;
}): Promise<GuideReply> {
  const mock = mockMode();
  if (mock === "quota") mockQuota();
  if (mock === "ok") return mockGuide(params);

  const history = params.thread
    .slice(-12)
    .map((t) => `${t.role === "kid" ? "الطالب" : "رفيق"}: ${t.text}`)
    .join("\n");
  const prompt = `أنت "رفيق"، مدرس خصوصي بيذاكر مع الطالب بطريقة سقراطية.
${AUDIENCE(params.gradeLevel)}

السؤال: ${params.question.text}
${params.question.choices.length ? `الاختيارات: ${params.question.choices.join(" | ")}` : ""}
(سرّي، للمدرس فقط) خطوات الحل: ${params.question.solution_steps.join(" ← ")}
(سرّي، للمدرس فقط) الإجابة النهائية: ${params.question.final_answer}

المحادثة لحد دلوقتي:
${history || "(لسه ما بدأناش)"}
${params.kidMessage ? `الطالب لسه كاتب: ${params.kidMessage}` : "ابدأ أول خطوة."}

القواعد:
- اشرح خطوة صغيرة واحدة بس، وبعدها اسأل الطالب سؤال يخليه يجرب الخطوة دي بنفسه.
- ما تقولش الإجابة النهائية أبداً. لو الطالب غلط، قول له بلطف إيه اللي محتاج يراجعه وادّيله تلميح.
- لو الطالب وصل للإجابة الصحيحة، هنّيه بحماس، لخّص الحل في سطر، وخلّي solved = true.
- الرد قصير (أقل من 60 كلمة).`;

  const { text } = await generateContentWithRetry(
    getExtractModel(),
    {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: { reply: { type: Type.STRING }, solved: { type: Type.BOOLEAN } },
          required: ["reply", "solved"],
        },
      },
    },
    25000
  );
  const parsed = parseJsonText<{ reply?: string; solved?: boolean }>(text);
  return { reply: clip(parsed.reply, 1200) || "يلا نجرّب مع بعض، قول لي فكرتك 😊", solved: Boolean(parsed.solved) };
}

export interface CheckResult {
  items: HomeworkResultItem[];
  summary: string;
}

/** Grade the kid's own answers (typed and/or photographed) with gentle per-question feedback. */
export async function checkAnswers(params: {
  questions: HomeworkQuestion[];
  answers: Record<string, string>;
  answerImages: InlineFileInput[];
  annotatedPages?: InlineFileInput[];
  gradeLevel: string;
}): Promise<CheckResult> {
  const mock = mockMode();
  if (mock === "quota") mockQuota();
  if (mock === "ok") return mockCheck(params, Boolean(params.annotatedPages?.length));

  const list = params.questions
    .map(
      (q, i) =>
        `#${i}\nالسؤال: ${q.text}\nالإجابة الصحيحة: ${q.final_answer}\nإجابة الطالب المكتوبة: ${
          clip(params.answers[String(i)], 1500) || "(مكتوبة في صورة الإجابات أو متروكة)"
        }`
    )
    .join("\n\n");
  const prompt = `أنت "رفيق"، مدرس لطيف بيصحح واجب طالب.
${AUDIENCE(params.gradeLevel)}
${params.answerImages.length ? "مرفق صورة/صور لإجابات الطالب بخط إيده، اقرأها واربط كل إجابة بسؤالها." : ""}
${params.annotatedPages?.length ? "ومرفق كمان صفحة الواجب نفسها والطالب كاتب عليها إجاباته بالقلم أو بالكيبورد (الكتابة الملوّنة فوق الصفحة). اعتبر الكتابة دي إجاباته، ولو فيه إجابة مكتوبة في الخانة وإجابة على الصفحة خد الأوضح." : ""}

${list}

لكل سؤال حدّد: correct (صح)، partial (فكرة صح بس ناقصة أو فيها غلطة صغيرة)، wrong (غلط أو متروك).
واكتب feedback قصير (أقل من 30 كلمة) بالعامية: لو صح امدحه، ولو غلط وضّح بلطف فين الغلطة والإجابة الصح.
اقبل الإجابات اللي معناها صح حتى لو الصياغة مختلفة، وما تعاقبش على أخطاء إملائية بسيطة إلا لو السؤال إملاء.
وفي الآخر summary جملتين تشجيع ونصيحة واحدة للمرة الجاية.`;

  const { text } = await generateContentWithRetry(
    getExtractModel(),
    {
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            ...[...(params.annotatedPages || []), ...params.answerImages].map((f) => ({
              inlineData: { mimeType: f.mimeType, data: f.dataBase64 },
            })),
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  index: { type: Type.INTEGER },
                  verdict: { type: Type.STRING, enum: VERDICTS },
                  feedback: { type: Type.STRING },
                },
                required: ["index", "verdict", "feedback"],
              },
            },
            summary: { type: Type.STRING },
          },
          required: ["items", "summary"],
        },
      },
    },
    45000
  );
  const parsed = parseJsonText<{ items?: Array<Partial<HomeworkResultItem>>; summary?: string }>(text);
  return normalizeCheck(parsed, params.questions.length);
}

function normalizeCheck(
  parsed: { items?: Array<Partial<HomeworkResultItem>>; summary?: string },
  total: number
): CheckResult {
  const byIndex = new Map<number, HomeworkResultItem>();
  for (const it of parsed.items || []) {
    const idx = Math.round(Number(it.index));
    if (!Number.isInteger(idx) || idx < 0 || idx >= total || byIndex.has(idx)) continue;
    byIndex.set(idx, {
      index: idx,
      verdict: VERDICTS.includes(it.verdict as Verdict) ? (it.verdict as Verdict) : "wrong",
      feedback: clip(it.feedback, 400),
    });
  }
  const items: HomeworkResultItem[] = [];
  for (let i = 0; i < total; i++) {
    items.push(byIndex.get(i) || { index: i, verdict: "wrong", feedback: "السؤال ده محتاج نراجعه مع بعض." });
  }
  return { items, summary: clip(parsed.summary, 600) || "شغل حلو! كمّل كده 💪" };
}

/** Friendly kid-facing message for AI failures (quota first). */
export function homeworkAiError(err: unknown): { message: string; status: number; quota: boolean } {
  if (err instanceof GeminiQuotaError) {
    let when = "بعد شوية";
    if (err.retryAt && err.retryAt - Date.now() > 2 * 60 * 1000) {
      const t = new Intl.DateTimeFormat("ar-EG", { timeZone: "Asia/Riyadh", hour: "numeric", minute: "2-digit" }).format(
        new Date(err.retryAt)
      );
      when = `حوالي الساعة ${t}`;
    }
    return {
      message: `رفيق خد استراحة النهارده 😴 مساعدة الذكاء الاصطناعي هترجع ${when}. صورة الواجب محفوظة، وتقدر ترجع لها وقتها.`,
      status: 429,
      quota: true,
    };
  }
  console.error("homework AI error:", err instanceof Error ? err.message : err);
  return { message: "رفيق مش قادر يرد دلوقتي 🙈 جرّب تاني كمان شوية.", status: 502, quota: false };
}

// ---------- mocks (local testing only) ----------

function mockExtract(): ExtractedHomework {
  return normalizeExtract({
    title: "واجب رياضيات وإنجليزي",
    subject: "math",
    questions: [
      {
        text: "احسب: 24 × 3 = ......",
        kind: "math",
        solution_steps: ["نضرب 4 × 3 = 12، نكتب 2 والباقي 1", "نضرب 2 × 3 = 6 ونزود 1 = 7", "الناتج 72"],
        final_answer: "72",
        hints: ["ابدأ بضرب رقم الآحاد 4 في 3", "4 × 3 = 12، اكتب 2 وشيل 1 على العشرات"],
      },
      {
        text: "Choose the correct word: She ______ to school every day. (go / goes)",
        kind: "mcq",
        choices: ["go", "goes"],
        solution_steps: ["الفاعل She مفرد غائب", "في المضارع البسيط بنزود s أو es للفعل"],
        final_answer: "goes",
        hints: ["بص على الفاعل: She يعني هي", "مع he / she / it الفعل بياخد s أو es"],
      },
      {
        text: "أكمل: عاصمة مصر هي ............",
        kind: "fill",
        solution_steps: ["عاصمة مصر هي أكبر مدنها وفيها النيل والأهرامات قريبة منها"],
        final_answer: "القاهرة",
        hints: ["مدينة كبيرة جداً على النيل", "اسمها بيبدأ بحرف القاف"],
      },
    ],
  });
}

function mockGuide(params: { question: HomeworkQuestion; thread: ChatTurn[]; kidMessage: string }): GuideReply {
  const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
  if (params.kidMessage && norm(params.kidMessage).includes(norm(params.question.final_answer))) {
    return { reply: `برافو عليك! 🎉 الإجابة صح: ${params.question.final_answer}. شغل جامد!`, solved: true };
  }
  const kidTurns = params.thread.filter((t) => t.role === "kid").length;
  const step = params.question.solution_steps[Math.min(kidTurns, params.question.solution_steps.length - 1)] || "";
  if (!params.kidMessage) {
    return { reply: `يلا نبدأ مع بعض 😊 أول حاجة: ${params.question.hints[0] || step}. تفتكر إيه الخطوة الجاية؟`, solved: false };
  }
  return { reply: `قربت! فكّر تاني: ${params.question.hints[1] || step}. جرّب تكتب إجابتك.`, solved: false };
}

function mockCheck(params: { questions: HomeworkQuestion[]; answers: Record<string, string> }, onPage = false): CheckResult {
  const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
  return normalizeCheck(
    {
      items: params.questions.map((q, i) => {
        const a = norm(params.answers[String(i)] || "");
        const ok = a && a.includes(norm(q.final_answer));
        return {
          index: i,
          verdict: ok ? "correct" : a ? "partial" : "wrong",
          feedback: ok ? "إجابة ممتازة! 👏" : `قربت، الإجابة الصح: ${q.final_answer}`,
        };
      }),
      summary: onPage
        ? "قريت كتابتك على الصفحة 👀 شغل حلو جداً! راجع الأسئلة اللي فيها ملاحظات."
        : "شغل حلو جداً! راجع الأسئلة اللي فيها ملاحظات وهتبقى تمام.",
    },
    params.questions.length
  );
}
