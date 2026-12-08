/**
 * Phase 6: questions proposed from a homework photo (or pasted text).
 *
 * Nothing here publishes anything. Proposals are drafts that only become a
 * real parent quiz after the parent explicitly approves each question —
 * `approvedCustomQuestions` is the server-side gate: any submitted question
 * without `approved === true` rejects the whole request, so a proposal can
 * never reach a child by accident or by a client bug.
 *
 * Two proposal sources:
 *  - Image: Google Gemini vision (the AI service already configured in the
 *    app). The image is processed in memory and never stored on the server.
 *  - Pasted text: the local rule-based parser below. No external service.
 *    It only understands clear patterns (definitions, explicit MCQ blocks,
 *    true/false lines); anything else yields no proposal rather than a guess.
 */

export interface ProposedQuestion {
  prompt: string;
  options: string[];
  /** index into options */
  correct: number;
  explanation: string;
  kind: "mcq" | "true_false";
}

export const MAX_PROPOSED = 15;
export const MAX_APPROVED = 30;

const clean = (v: unknown, max: number): string =>
  String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const normKey = (s: string): string =>
  s.replace(/[ً-ٰٟ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Validate/normalize one raw proposal (from Gemini or the client). Null when unusable. */
export function normalizeProposedQuestion(raw: unknown): ProposedQuestion | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const prompt = clean(r.prompt, 300);
  if (prompt.length < 3) return null;
  const rawOptions = Array.isArray(r.options) ? r.options : [];
  const options = rawOptions.map((o) => clean(o, 160)).filter(Boolean);
  if (options.length < 2 || options.length > 6) return null;
  if (new Set(options.map(normKey)).size !== options.length) return null;

  let correct = -1;
  const idxRaw = r.correct ?? r.correct_index ?? r.correctIndex;
  if (idxRaw !== undefined && idxRaw !== null && idxRaw !== "") {
    const n = Math.round(Number(idxRaw));
    // index refers to the original (unfiltered) list when it still lines up
    if (Number.isInteger(n) && n >= 0 && n < rawOptions.length) {
      const text = clean(rawOptions[n], 160);
      correct = options.findIndex((o) => normKey(o) === normKey(text));
    }
  }
  if (correct < 0 && typeof r.correct_answer === "string") {
    correct = options.findIndex((o) => normKey(o) === normKey(clean(r.correct_answer, 160)));
  }
  if (correct < 0) return null;

  const kind: ProposedQuestion["kind"] =
    r.kind === "true_false" || (options.length === 2 && options.every((o) => ["صح", "خطأ", "غلط"].includes(o)))
      ? "true_false"
      : "mcq";
  return { prompt, options, correct, explanation: clean(r.explanation, 400), kind };
}

/** Normalize a list of raw proposals, dropping invalid ones and duplicate prompts. */
export function normalizeProposedQuestions(raw: unknown, max = MAX_PROPOSED): ProposedQuestion[] {
  if (!Array.isArray(raw)) return [];
  const out: ProposedQuestion[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const q = normalizeProposedQuestion(item);
    if (!q) continue;
    const key = normKey(q.prompt);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(q);
    if (out.length >= Math.max(1, Math.min(MAX_PROPOSED, max))) break;
  }
  return out;
}

// ============================================================================ pasted-text parser (local, no external service)

/**
 * Rule-based proposals from pasted homework text. Deliberately conservative:
 *  1. Explicit MCQ blocks: a question line ending in ؟ or ? followed by
 *     option lines starting with أ) ب) ج) د) (or a) b) c) d) / - ), with the
 *     correct option marked by a trailing * or (صح) / (الإجابة الصحيحة).
 *     Blocks without a marked answer are skipped — never guessed.
 *  2. True/false lines: "صح أم خطأ: <statement>" (answer defaults to صح and
 *     the parent flips it during review if needed; the explanation says so).
 *  3. Definitions: "<term> هو/هي/يعني <definition>." — needs at least two
 *     definitions so distractors come from the other definitions in the text.
 */
export function questionsFromText(text: string, max = 10): ProposedQuestion[] {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 400);
  const out: ProposedQuestion[] = [];
  const used = new Set<number>();

  const optionRe = /^(?:[أابجدهـa-eA-E]|[1-5])\s*[).\-:]\s*(.+)$/;
  const correctMarkRe = /\s*(?:\*|\(صح\)|\(الإجابة الصحيحة\)|\(الصحيحة\))\s*$/;

  // 1) explicit MCQ blocks
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/^(?:س\s*[:\-]\s*|سؤال\s*\d*\s*[:\-]\s*)/, "");
    if (!/[؟?]\s*$/.test(line)) continue;
    const options: string[] = [];
    let correct = -1;
    let j = i + 1;
    for (; j < lines.length && options.length < 6; j++) {
      const m = lines[j].match(optionRe);
      if (!m) break;
      let opt = m[1].trim();
      if (correctMarkRe.test(opt)) {
        correct = options.length;
        opt = opt.replace(correctMarkRe, "").trim();
      }
      if (opt) options.push(opt);
    }
    if (options.length >= 2 && correct >= 0) {
      out.push({ prompt: line, options, correct, explanation: "", kind: "mcq" });
      for (let k = i; k < j; k++) used.add(k);
      i = j - 1;
    }
  }

  // 2) true/false lines
  lines.forEach((line, i) => {
    if (used.has(i)) return;
    const m = line.match(/^(?:صح\s*(?:أم|او|أو|\/)\s*(?:خطأ|غلط)|true\s*(?:or|\/)\s*false)\s*[:\-]\s*(.+)$/i);
    if (!m) return;
    const statement = m[1].replace(/[؟?]\s*$/, "").trim();
    if (statement.length < 3) return;
    out.push({
      prompt: `صح أم خطأ: ${statement}`,
      options: ["صح", "خطأ"],
      correct: 0,
      explanation: "الإجابة مضبوطة على «صح» تلقائيًا من النص — راجعها وعدّلها لو الجملة غلط.",
      kind: "true_false",
    });
    used.add(i);
  });

  // 3) definitions -> MCQ with distractors from the other definitions
  const defs: Array<{ term: string; def: string }> = [];
  lines.forEach((line, i) => {
    if (used.has(i)) return;
    const m = line.replace(/^[•\-*]\s*/, "").match(/^(.{2,60}?)\s+(?:هو|هي|يعني|تُعرَّف بأنها|يُعرَّف بأنه)\s+(.{3,160}?)[.。]?\s*$/);
    if (!m) return;
    const term = m[1].trim();
    const def = m[2].trim();
    if (/[؟?]/.test(term) || defs.some((d) => normKey(d.term) === normKey(term))) return;
    defs.push({ term, def });
  });
  if (defs.length >= 2) {
    defs.forEach((d, i) => {
      const distractors = defs.filter((_, k) => k !== i).map((x) => x.def).slice(0, 3);
      const options = [d.def, ...distractors];
      // deterministic rotation so the correct answer is not always first
      const rot = i % options.length;
      const rotated = [...options.slice(rot), ...options.slice(0, rot)];
      out.push({
        prompt: `ما المقصود بـ«${d.term}»؟`,
        options: rotated,
        correct: rotated.indexOf(d.def),
        explanation: `${d.term} هو ${d.def}.`,
        kind: "mcq",
      });
    });
  }

  return normalizeProposedQuestions(out, max);
}

// ============================================================================ approval gate

export interface ApprovedQuestionInput extends Partial<ProposedQuestion> {
  approved?: unknown;
}

/**
 * The no-publish-without-approval gate. Every submitted question must carry
 * an explicit `approved: true` from the parent's review screen; a single
 * unapproved (or malformed) question rejects the whole submission. Returns
 * custom-question inputs ready for createParentQuiz.
 */
export function approvedCustomQuestions(
  items: unknown
): { custom: Array<{ prompt: string; options: string[]; correct: number; explanation: string }> } | { error: string } {
  if (!Array.isArray(items) || items.length === 0) {
    return { error: "اعتمد سؤال واحد على الأقل قبل الإرسال" };
  }
  if (items.length > MAX_APPROVED) return { error: `الحد الأقصى ${MAX_APPROVED} سؤال معتمد في المرة` };
  const custom: Array<{ prompt: string; options: string[]; correct: number; explanation: string }> = [];
  for (const item of items) {
    const approved = item && typeof item === "object" ? (item as ApprovedQuestionInput).approved : undefined;
    if (approved !== true) {
      return { error: "فيه سؤال مش معتمد. الأسئلة ما بتتبعتش للطفل غير بعد اعتماد كل سؤال" };
    }
    const q = normalizeProposedQuestion(item);
    if (!q) return { error: "فيه سؤال معتمد ناقص (نص أو اختيارات أو إجابة صحيحة). كمّله أو شيل اعتماده" };
    custom.push({ prompt: q.prompt, options: q.options, correct: q.correct, explanation: q.explanation });
  }
  return { custom };
}
