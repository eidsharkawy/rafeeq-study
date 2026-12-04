/**
 * Lesson explanatory summary ("ملخص الدرس"): pure helpers shared by the app and the one-off
 * generation script. Keep this file free of app imports and of non-erasable TypeScript syntax
 * (no enums, no parameter properties) so Node can run it directly with type stripping.
 */

export const SUMMARY_SUBJECTS = ["math"] as const;

export const LESSON_SUMMARIES_DDL = `
  CREATE TABLE IF NOT EXISTS lesson_summaries (
    folder_id TEXT PRIMARY KEY REFERENCES folders(id) ON DELETE CASCADE,
    content_json TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT '',
    source_chars INTEGER NOT NULL DEFAULT 0,
    generated_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;

export interface SummaryRule {
  name: string;
  statement: string;
}
export interface SummaryExample {
  problem: string;
  steps: string[];
  answer: string;
}
export interface SummaryMistake {
  mistake: string;
  correction: string;
}
export interface SummaryCheck {
  question: string;
  answer: string;
}
export interface LessonSummaryContent {
  idea: string;
  rules: SummaryRule[];
  examples: SummaryExample[];
  mistakes: SummaryMistake[];
  check: SummaryCheck[];
}

export interface SummarySourceChunk {
  from: number;
  to: number;
  text: string;
}

const MAX_CONTEXT_CHARS = 14000;

/** Split saved source summaries of the form "(ص 3-10): text" into page-range chunks. */
export function parseSourceChunks(summaryText: string): SummarySourceChunk[] {
  const out: SummarySourceChunk[] = [];
  const re = /^\(ص\s*(\d+)(?:\s*-\s*(\d+))?\)\s*:\s*([\s\S]*?)(?=^\(ص\s*\d+|\s*$(?![\s\S]))/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(summaryText))) {
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    const text = m[3].trim();
    if (text) out.push({ from, to, text });
  }
  return out;
}

/** Chunks overlapping [min,max]; when the page span is huge (noisy data) nothing is returned. */
export function pickSourceChunks(
  chunks: SummarySourceChunk[],
  minPage: number | null,
  maxPage: number | null
): SummarySourceChunk[] {
  if (minPage == null || maxPage == null) return [];
  if (maxPage - minPage > 40) return [];
  return chunks.filter((c) => c.to >= minPage && c.from <= maxPage);
}

export function buildLessonContext(input: {
  cards: Array<{ front: string; back: string; source_page?: number | null }>;
  questions: Array<{
    prompt: string;
    correct_answer: string;
    explanation_ar?: string;
    source_page?: number | null;
  }>;
  chunks: SummarySourceChunk[];
}): string {
  const parts: string[] = [];
  if (input.chunks.length > 0) {
    parts.push(
      "ملخصات صفحات الكتاب المرتبطة بالدرس:\n" +
        input.chunks.map((c) => `(ص ${c.from}-${c.to}): ${c.text}`).join("\n\n")
    );
  }
  if (input.cards.length > 0) {
    parts.push(
      "بطاقات الدرس (مفاهيم وأمثلة من الكتاب):\n" +
        input.cards
          .map((c) => `${c.source_page ? `[ص ${c.source_page}] ` : ""}س: ${c.front}\nج: ${c.back}`)
          .join("\n\n")
    );
  }
  if (input.questions.length > 0) {
    parts.push(
      "أسئلة محلولة من الدرس:\n" +
        input.questions
          .slice(0, 24)
          .map(
            (q) =>
              `${q.source_page ? `[ص ${q.source_page}] ` : ""}${q.prompt} => ${q.correct_answer}${
                q.explanation_ar ? ` (${q.explanation_ar})` : ""
              }`
          )
          .join("\n")
    );
  }
  return parts.join("\n\n").slice(0, MAX_CONTEXT_CHARS).trim();
}

export function buildSummaryPrompt(params: {
  title: string;
  gradeLevel: string;
  contextText: string;
}): string {
  return `أنت معلم رياضيات مصري خبير وصبور لـ (${params.gradeLevel || "المرحلة الإعدادية"}). مهمتك أن تكتب "ملخص شرح" للدرس "${params.title}" يجعل الطالب يفهم الدرس فهماً حقيقياً من الصفر، وليس مجرد حفظ بطاقات.

اعتمد فقط على محتوى الدرس أدناه (ملخصات صفحات الكتاب وبطاقات وأسئلة الدرس). لا تضف قواعد أو مفاهيم من خارج هذا الدرس، ولا تخلط به دروساً أخرى.

اكتب بالعربية الواضحة المبسطة المناسبة لهذه المرحلة، بنبرة معلم يشرح لطالب أمامه.

المطلوب (JSON فقط):
1) idea: شرح الفكرة ببساطة في فقرتين إلى ثلاث فقرات قصيرة (افصل بين الفقرات بسطر فارغ). ابدأ بسؤال "ليه بنتعلم ده؟" أو مثال من الحياة ثم الفكرة نفسها. اشرح الرموز والمصطلحات الجديدة بكلمات بسيطة.
2) rules: القواعد والقوانين الأساسية للدرس (من 3 إلى 8). لكل قاعدة: name (اسم قصير) و statement (نص القاعدة أو القانون ومعها شرط استخدامها إن وجد).
3) examples: من 2 إلى 4 أمثلة محلولة خطوة بخطوة. لكل مثال: problem (نص المسألة) و steps (مصفوفة خطوات، كل خطوة جملة قصيرة تشرح "ماذا فعلنا ولماذا" مع العملية الحسابية) و answer (الإجابة النهائية). الأمثلة تتدرج من السهل إلى الأصعب، ويجب أن تكون صحيحة حسابياً مئة بالمئة؛ راجع كل خطوة قبل كتابتها.
4) mistakes: من 3 إلى 5 أخطاء شائعة يقع فيها الطلاب. لكل خطأ: mistake (الخطأ) و correction (الصواب ولماذا).
5) check: اختبار ذاتي قصير من 3 إلى 5 أسئلة تغطي الدرس، لكل سؤال: question و answer (الإجابة مع سطر واحد يوضح الحل).

قواعد كتابة الرياضيات (مهمة جداً):
- اكتب كل تعبير أو معادلة أو عملية رياضية بين علامتي backtick هكذا: \`3 × 4 = 12\` (بالأرقام الإنجليزية 0-9). لا تكتب LaTeX ولا علامات $.
- استخدم الرموز العادية فقط: × ÷ √ ∛ ² ³ ⁴ ≠ ≤ ≥ ∈ ∉ ∪ ∩ ⊂ ⊄ π ∞ ± ° ∠ △ ≅ ~ ، واكتب الكسور هكذا \`3/4\` والأسس هكذا \`x²\` أو \`2^5\` والجذور هكذا \`√12\`.
- الفترات تُكتب هكذا: \`[2, 5[\` و\`]-∞, 3]\`.
- لا تضع نصاً عربياً طويلاً داخل الـ backtick؛ ضع داخله التعبير الرياضي فقط، واكتب الشرح العربي خارجه.
- لا تستخدم ماركداون آخر (لا * ولا # ولا جداول).

محتوى الدرس:
${params.contextText}`;
}

/** Response schema in Gemini REST form (plain strings so this file needs no SDK import). */
export const SUMMARY_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    idea: { type: "STRING" },
    rules: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { name: { type: "STRING" }, statement: { type: "STRING" } },
        required: ["name", "statement"],
      },
    },
    examples: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          problem: { type: "STRING" },
          steps: { type: "ARRAY", items: { type: "STRING" } },
          answer: { type: "STRING" },
        },
        required: ["problem", "steps", "answer"],
      },
    },
    mistakes: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { mistake: { type: "STRING" }, correction: { type: "STRING" } },
        required: ["mistake", "correction"],
      },
    },
    check: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { question: { type: "STRING" }, answer: { type: "STRING" } },
        required: ["question", "answer"],
      },
    },
  },
  required: ["idea", "rules", "examples", "mistakes", "check"],
};

function str(v: unknown, max = 1200): string {
  return typeof v === "string" ? v.replace(/\r/g, "").trim().slice(0, max) : "";
}

/** Validate and clean model output. Returns null when the summary is not usable. */
export function normalizeSummary(raw: unknown): LessonSummaryContent | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const idea = str(r.idea, 4000);
  const rules = list(r.rules)
    .map((x) => x as Record<string, unknown>)
    .map((x) => ({ name: str(x?.name, 120), statement: str(x?.statement, 700) }))
    .filter((x) => x.name && x.statement)
    .slice(0, 8);
  const examples = list(r.examples)
    .map((x) => x as Record<string, unknown>)
    .map((x) => ({
      problem: str(x?.problem, 700),
      steps: list(x?.steps)
        .map((s) => str(s, 500))
        .filter(Boolean)
        .slice(0, 12),
      answer: str(x?.answer, 400),
    }))
    .filter((x) => x.problem && x.steps.length > 0 && x.answer)
    .slice(0, 4);
  const mistakes = list(r.mistakes)
    .map((x) => x as Record<string, unknown>)
    .map((x) => ({ mistake: str(x?.mistake, 500), correction: str(x?.correction, 600) }))
    .filter((x) => x.mistake && x.correction)
    .slice(0, 5);
  const check = list(r.check)
    .map((x) => x as Record<string, unknown>)
    .map((x) => ({ question: str(x?.question, 500), answer: str(x?.answer, 600) }))
    .filter((x) => x.question && x.answer)
    .slice(0, 5);
  if (!idea || rules.length === 0 || examples.length < 2 || check.length < 3) return null;
  return { idea, rules, examples, mistakes, check };
}

/** Segments inside backticks that are plain-number arithmetic chains like `3 × 4 = 12` or `10 - 4 = 6 = 2 × 3`. */
function evalPlain(expr: string): number | null {
  const cleaned = expr.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\s+/g, "");
  if (!cleaned || !/^[0-9.+\-*/()]+$/.test(cleaned)) return null;
  if (/[+\-*/]{3,}/.test(cleaned) || /^[*/]|[+\-*/]$/.test(cleaned)) return null;
  try {
    const v = Function(`"use strict"; return (${cleaned});`)() as unknown;
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** Returns the arithmetic statements that are checkable and wrong (empty array = nothing found wrong). */
export function findArithmeticErrors(text: string): string[] {
  const bad: string[] = [];
  for (const m of text.matchAll(/`([^`]+)`/g)) {
    const seg = m[1].trim();
    if (!seg.includes("=")) continue;
    const sides = seg.split("=").map((s) => s.trim());
    if (sides.length < 2 || sides.some((s) => !s)) continue;
    const values = sides.map(evalPlain);
    if (values.some((v) => v === null)) continue;
    const first = values[0] as number;
    if (values.some((v) => Math.abs((v as number) - first) > 1e-9 * Math.max(1, Math.abs(first)))) bad.push(seg);
  }
  return bad;
}

export function summaryArithmeticErrors(c: LessonSummaryContent): string[] {
  const texts = [
    c.idea,
    ...c.rules.map((r) => r.statement),
    ...c.examples.flatMap((e) => [e.problem, ...e.steps, e.answer]),
    ...c.mistakes.flatMap((m) => [m.mistake, m.correction]),
    ...c.check.flatMap((q) => [q.question, q.answer]),
  ];
  return texts.flatMap((t) => findArithmeticErrors(t));
}
