/**
 * Book-page fact check: pure helpers shared by the app and the one-off audit script.
 * Keep this file free of app imports and of non-erasable TypeScript syntax so Node can run it
 * directly with type stripping (node --experimental-strip-types).
 *
 * Every generated question / card / lesson-summary claim is compared with the saved page text of its
 * unit ("(ص 3-10): ..." chunks in lesson_sources.summary_text). One cheap model call per batch returns
 * only the items that the page text CONTRADICTS or does not support.
 */

export type FactItemType = "questions" | "study_cards" | "lesson_summaries";
export const FACT_ITEM_TYPES: FactItemType[] = ["questions", "study_cards", "lesson_summaries"];

export interface PageChunk {
  from: number;
  to: number;
  text: string;
}

export const FACT_BATCH = 40;
export const FACT_MAX_PAGE_CHARS = 36000;
/** Items of one request must sit within this many pages of each other (so their page text fits). */
export const FACT_PAGE_SPAN = 8;
export const FACT_MIN_PAGE_CHARS = 150;

/** Split "(ص 3-10): text" blocks. Text without page markers becomes one chunk with no page range. */
export function parsePageChunks(text: string): PageChunk[] {
  const src = String(text || "");
  const out: PageChunk[] = [];
  const re = /^\(ص\s*(\d+)(?:\s*-\s*(\d+))?\)\s*:?\s*([\s\S]*?)(?=^\(ص\s*\d+|$(?![\s\S]))/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    const t = m[3].trim();
    if (t) out.push({ from, to, text: t });
    if (re.lastIndex === m.index) re.lastIndex++;
  }
  if (out.length === 0 && src.trim()) out.push({ from: 0, to: 0, text: src.trim() });
  return out;
}

/**
 * Page text for a batch: chunks overlapping the items' pages (±1), or every chunk when the items have
 * no usable pages. Capped at maxChars (chunks closest to the pages first).
 */
export function selectPageText(sourceTexts: string[], pages: number[], maxChars = FACT_MAX_PAGE_CHARS): string {
  const chunks = sourceTexts.flatMap(parsePageChunks);
  if (chunks.length === 0) return "";
  const ps = pages.filter((p) => Number.isFinite(p) && p > 0);
  let picked = chunks;
  if (ps.length > 0) {
    const lo = Math.min(...ps) - 1;
    const hi = Math.max(...ps) + 1;
    const near = chunks.filter((c) => c.from === 0 || (c.to >= lo && c.from <= hi));
    if (near.length > 0 && hi - lo <= 42) picked = near;
  }
  const mid = ps.length ? (Math.min(...ps) + Math.max(...ps)) / 2 : 0;
  const ordered = ps.length
    ? [...picked].sort((a, b) => Math.abs((a.from + a.to) / 2 - mid) - Math.abs((b.from + b.to) / 2 - mid))
    : picked;
  const keep: PageChunk[] = [];
  let total = 0;
  for (const c of ordered) {
    const len = c.text.length + 16;
    if (total + len > maxChars) {
      if (keep.length === 0) keep.push({ ...c, text: c.text.slice(0, maxChars) });
      break;
    }
    keep.push(c);
    total += len;
  }
  keep.sort((a, b) => a.from - b.from);
  return keep.map((c) => (c.from ? `(ص ${c.from}${c.to !== c.from ? `-${c.to}` : ""}): ${c.text}` : c.text)).join("\n\n");
}

/** One short line per item, the way the model sees it. */
export function factItemText(t: FactItemType, r: Record<string, unknown>): string {
  if (t === "questions") {
    let opts: string[] = [];
    try {
      opts = (JSON.parse(String(r.options_json || "[]")) as unknown[]).map((o) => String(o));
    } catch {
      /* ignore */
    }
    const ex = String(r.explanation_ar || "").trim();
    return `سؤال: ${String(r.prompt || "").slice(0, 260)}${opts.length ? ` | الاختيارات: ${opts.join(" / ").slice(0, 200)}` : ""} | الإجابة المعتمدة: ${String(r.correct_answer || "").slice(0, 120)}${ex ? ` | الشرح: ${ex.slice(0, 160)}` : ""}`;
  }
  if (t === "study_cards") return `بطاقة: ${String(r.front || "").slice(0, 220)} => ${String(r.back || "").slice(0, 260)}`;
  return String(r.text || "");
}

interface SummaryLike {
  idea?: string;
  rules?: Array<{ name?: string; statement?: string }>;
  examples?: Array<{ problem?: string; answer?: string }>;
  mistakes?: Array<{ mistake?: string; correction?: string }>;
  check?: Array<{ question?: string; answer?: string }>;
  kind?: string;
}

/** Factual claims of a lesson summary, one per line (math worked examples are left to the arithmetic check). */
export function summaryClaims(content: SummaryLike): string[] {
  const out: string[] = [];
  if (content.idea?.trim()) out.push(`الفكرة: ${content.idea.trim().slice(0, 300)}`);
  for (const r of content.rules || []) {
    const s = [r.name, r.statement].filter(Boolean).join(": ").trim();
    if (s) out.push(`قاعدة: ${s.slice(0, 300)}`);
  }
  if (content.kind && content.kind !== "math") {
    for (const e of content.examples || []) {
      const s = [e.problem, e.answer].filter(Boolean).join(" => ").trim();
      if (s) out.push(`مثال: ${s.slice(0, 260)}`);
    }
  }
  for (const m of content.mistakes || []) if (m.correction?.trim()) out.push(`تصحيح: ${m.correction.trim().slice(0, 220)}`);
  for (const c of content.check || []) {
    const s = [c.question, c.answer].filter(Boolean).join(" => ").trim();
    if (s) out.push(`سؤال مراجعة: ${s.slice(0, 260)}`);
  }
  return out;
}

export function buildFactPrompt(input: {
  subjectName: string;
  gradeLevel: string;
  pageText: string;
  items: string[];
}): string {
  const lines = input.items.map((t, i) => `[${i}] ${t}`).join("\n");
  return `أنت مدقق حقائق لمحتوى تعليمي لمادة «${input.subjectName}» (${input.gradeLevel || ""}).
نص صفحات الكتاب (المرجع الوحيد):
<<<
${input.pageText}
>>>

النص مقروء آلياً من صور الصفحات فقد يحتوي أخطاء إملائية صغيرة أو كلمات ناقصة؛ تجاهلها ولا تعتبرها تناقضاً. قارن كل عنصر بنص الكتاب فقط. رجّع فقط العناصر التي فيها مشكلة:
- "contradicted": العنصر أو إجابته المعتمدة تقول معلومة يناقضها نص الكتاب بوضوح (شخص أو تاريخ أو مكان أو رقم أو تعريف أو سبب مختلف). مثال: الكتاب يقول إن فيليب الثاني وحّد المدن اليونانية والسؤال يقول الإسكندر.
- "unsupported": معلومة محددة غير موجودة في النص ولا يمكن استنتاجها منه.
لا ترجع العناصر الصحيحة أو العامة أو اللغوية/الحسابية التي لا تحتاج نصاً. لو غير متأكد اختر "unsupported" وليس "contradicted".
لا تعتبر اختلاف رقم الصفحة أو الصياغة أو عدم ذكر المعلومة تناقضاً؛ التناقض فقط لو النص يقول عكس المعلومة صراحةً.
لكل عنصر: i = رقمه، verdict، note = سبب قصير بالعربي (أقل من 15 كلمة)، correct = المعلومة الصحيحة من الكتاب لو contradicted، quote = جملة منسوخة حرفياً من نص الكتاب أعلاه تثبت التناقض (إلزامية لـ contradicted، وإلا اكتب unsupported).

العناصر:
${lines}`;
}

/** JSON schema in the shape @google/genai expects (plain strings instead of the Type enum). */
export const FACT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    r: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          i: { type: "INTEGER" },
          verdict: { type: "STRING" },
          note: { type: "STRING" },
          correct: { type: "STRING" },
          quote: { type: "STRING" },
        },
        required: ["i", "verdict"],
      },
    },
  },
  required: ["r"],
};

export interface FactVerdict {
  i: number;
  verdict: "contradicted" | "unsupported";
  note: string;
  correct: string;
}

/** Letters/digits only, Arabic variants folded: used to find a model quote inside the page text. */
export function foldForQuote(s: string): string {
  return String(s || "")
    .replace(/\[ص\s*\d+\]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** A quote counts when at least 12 folded characters of it appear verbatim in the page text. */
export function quoteInText(quote: string, pageText: string): boolean {
  const q = foldForQuote(quote);
  return q.length >= 12 && foldForQuote(pageText).includes(q);
}

export function parseFactVerdicts(text: string | undefined, n: number, pageText?: string): FactVerdict[] {
  if (!text) throw new Error("empty fact-check response");
  const raw = (JSON.parse(text) as { r?: Array<Record<string, unknown>> }).r || [];
  const seen = new Set<number>();
  const out: FactVerdict[] = [];
  for (const v of raw) {
    const i = Number(v.i);
    const verdict = String(v.verdict || "").trim();
    if (!Number.isInteger(i) || i < 0 || i >= n || seen.has(i)) continue;
    if (verdict !== "contradicted" && verdict !== "unsupported") continue;
    seen.add(i);
    // A contradiction must come with a verbatim quote from the book text; otherwise it is only "unsupported".
    const quoted = pageText === undefined || quoteInText(String(v.quote || ""), pageText);
    out.push({
      i,
      verdict: verdict === "contradicted" && !quoted ? "unsupported" : verdict,
      note: String(v.note || "").slice(0, 200),
      correct: String(v.correct || "").slice(0, 200),
    });
  }
  return out;
}

/** Deterministic mock for tests: "[[fact]]" is contradicted, "[[unsupported]]" is unsupported. */
export function mockFactVerdicts(items: string[]): FactVerdict[] {
  const out: FactVerdict[] = [];
  items.forEach((t, i) => {
    if (t.includes("[[fact]]")) out.push({ i, verdict: "contradicted", note: "الكتاب بيقول غير كده", correct: "" });
    else if (t.includes("[[unsupported]]")) out.push({ i, verdict: "unsupported", note: "مش موجود في الصفحة", correct: "" });
  });
  return out;
}

export function factDetail(v: FactVerdict): string {
  const base = v.note || (v.verdict === "contradicted" ? "معلومة مخالفة لصفحة الكتاب" : "مش موجودة في صفحة الكتاب");
  return (v.correct ? `${base} — الصح: ${v.correct}` : base).slice(0, 300);
}

export const FACT_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"];

// ---------------------------------------------------------------- full book text (per-page OCR / text layer)

/** Same key for a source name ("book.pdf (ص 3-10)") and a stored book: file name without extension, separators collapsed. */
export function bookTextKey(name: string): string {
  return String(name || "")
    .replace(/\(ص\s*\d+\s*-\s*\d+\)[\s\S]*$/, "")
    .trim()
    .replace(/\.pdf$/i, "")
    .replace(/[_\-–—\s]+/g, " ")
    .trim()
    .toLowerCase();
}

export function sourceRange(name: string): { book: string; a: number; b: number } | null {
  const m = /^(.*?)\s*\(ص\s*(\d+)\s*-\s*(\d+)\)/.exec(name || "");
  return m ? { book: bookTextKey(m[1]), a: Number(m[2]), b: Number(m[3]) } : null;
}

/**
 * Texts the fact check reads for a unit. A source whose book has stored per-page text for its range contributes
 * those pages ("(ص n): text") instead of its short summary; every other source keeps contributing its summary.
 */
export function buildUnitTexts(
  sources: Array<{ source_name: string; summary_text: string }>,
  getPages: (bookKey: string, from: number, to: number) => Array<{ page: number; text: string }>
): { texts: string[]; fullPages: number; pageSet: Set<number> } {
  const texts: string[] = [];
  let fullPages = 0;
  const pageSet = new Set<number>();
  const seen = new Set<string>();
  for (const s of sources) {
    const r = sourceRange(s.source_name);
    const pages = r && !/مراجع/.test(s.source_name) ? getPages(r.book, r.a, r.b) : [];
    if (pages.length > 0) {
      for (const p of pages) {
        const k = `${r!.book}|${p.page}`;
        if (seen.has(k)) continue;
        seen.add(k);
        texts.push(`(ص ${p.page}): ${p.text}`);
        fullPages++;
        pageSet.add(p.page);
      }
    } else if (String(s.summary_text || "").trim()) texts.push(String(s.summary_text));
  }
  return { texts, fullPages, pageSet };
}

/** Split sorted items into batches: at most maxLines model lines and a page span of at most FACT_PAGE_SPAN. */
export function batchByPageSpan<T extends { pages: number[]; lines: string[] }>(items: T[], maxLines = FACT_BATCH, span = FACT_PAGE_SPAN): T[][] {
  const sorted = [...items].sort((a, b) => (a.pages[0] ?? 1e9) - (b.pages[0] ?? 1e9));
  const out: T[][] = [];
  let cur: T[] = [];
  let n = 0;
  let first: number | null = null;
  for (const it of sorted) {
    const p = it.pages[0] ?? null;
    const tooWide = first != null && p != null && p - first > span;
    if (cur.length && (n + it.lines.length > maxLines || tooWide)) {
      out.push(cur);
      cur = [];
      n = 0;
      first = null;
    }
    if (first == null && p != null) first = p;
    cur.push(it);
    n += it.lines.length;
  }
  if (cur.length) out.push(cur);
  return out;
}
