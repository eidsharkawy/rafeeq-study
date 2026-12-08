import { parseGrade } from "./grades";

/**
 * Explain the mistake (شرح الغلطة) — pure, client-safe helpers.
 *
 * On a wrong answer Rafiq shows ONE simple Arabic sentence explaining why
 * the correct answer is right. These helpers normalize any explanation
 * (stored, generated, or fallback) to a single sentence, build the strict
 * generation prompt, and provide the deterministic safe fallback.
 */

export type LevelBand = "primary" | "prep" | "other";

/** School band from the stored grade label — drives wording level + cache key. */
export function levelBandForGrade(grade: string | null | undefined): LevelBand {
  const stage = parseGrade(grade).option?.stage;
  if (stage === "primary" || stage === "kg") return "primary";
  if (stage === "prep") return "prep";
  return "other";
}

const MAX_SENTENCE_CHARS = 240;

/**
 * Trim an explanation to ONE sentence without distorting it: strip markdown
 * noise, keep the first sentence (a dot between digits is a decimal, not a
 * sentence end), cap the length at a word boundary, end with punctuation.
 * Returns "" for empty input.
 */
export function oneSentence(raw: string | null | undefined): string {
  let text = String(raw || "")
    .replace(/\*\*/g, "")
    .replace(/^\s*[-•*]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["'«»]+/, "")
    .replace(/["'»]+$/, "")
    .trim();
  if (!text) return "";

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "." || ch === "؟" || ch === "!" || ch === "…") {
      const prev = text[i - 1] || "";
      const next = text[i + 1] || "";
      if (ch === "." && /\d/.test(prev) && /\d/.test(next)) continue; // decimal
      if (next === "" || next === " ") {
        text = text.slice(0, i + 1).trim();
        break;
      }
    }
  }

  if (text.length > MAX_SENTENCE_CHARS) {
    const cut = text.slice(0, MAX_SENTENCE_CHARS);
    const lastSpace = cut.lastIndexOf(" ");
    text = (lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim();
  }
  if (!/[.؟!…]$/.test(text)) text += ".";
  return text;
}

/**
 * Deterministic safe fallback: states only what the data already proves
 * (the correct answer), never an invented reasoning claim.
 */
export function fallbackExplanation(correctAnswer: string): string {
  const correct = String(correctAnswer || "").trim();
  if (!correct) return "راجع الإجابة الصحيحة اللي ظهرت قدامك وافتكرها للمرة الجاية.";
  return oneSentence(`الإجابة الصحيحة هي «${correct}»، ركّز عليها وافتكرها لما ييجي السؤال ده تاني`);
}

/** Stored-data sentence for a vocab word: the meaning itself, nothing invented. */
export function wordExplanation(word: string, meaningAr: string): string {
  return oneSentence(`كلمة «${String(word).trim()}» معناها «${String(meaningAr).trim()}»، فدي هي الإجابة الصحيحة`);
}

/** Deterministic times-tables sentence: repeated addition, always true. */
export function timesExplanation(a: number, b: number): string {
  const answer = a * b;
  if (a > 1 && a <= 12 && b >= 1) {
    const parts = Array.from({ length: a }, () => String(b)).join(" + ");
    return oneSentence(`${a} × ${b} = ${answer}، لأنها ${parts}`);
  }
  return oneSentence(`${a} × ${b} = ${answer}، فده هو الناتج الصحيح`);
}

const LEVEL_TEXT: Record<LevelBand, string> = {
  primary: "طالب في المرحلة الابتدائية (حوالي الصف الرابع الابتدائي)، فاستخدم كلمات بسيطة جدًا وجملة قصيرة",
  prep: "طالب في المرحلة الإعدادية (حوالي الصف الثاني الإعدادي)، فاستخدم لغة واضحة ومباشرة",
  other: "طالب مدرسة، فاستخدم لغة بسيطة وواضحة",
};

/**
 * Strict generation prompt. Contains only the question, the options, the
 * chosen wrong answer and the correct answer — never a child name or any
 * personal data.
 */
export function buildExplainPrompt(input: {
  prompt: string;
  options: string[];
  chosen: string;
  correctAnswer: string;
  levelBand: LevelBand;
}): string {
  const optionsLine = input.options.length
    ? `\nالاختيارات: ${input.options.join(" / ")}`
    : "";
  return [
    "أنت رفيق، صديق مذاكرة لطيف. الطالب جاوب غلط على سؤال، ومهمتك تشرح له الغلطة.",
    `المستوى: ${LEVEL_TEXT[input.levelBand]}.`,
    "",
    `السؤال: ${input.prompt}${optionsLine}`,
    `إجابة الطالب الغلط: ${input.chosen}`,
    `الإجابة الصحيحة: ${input.correctAnswer}`,
    "",
    "اكتب جملة عربية واحدة فقط، بسيطة وقصيرة، تشرح ليه الإجابة الصحيحة هي الصح وليه اختيار الطالب غلط.",
    "قواعد صارمة:",
    "- جملة واحدة فقط، من غير أي مقدمة أو عنوان أو نقاط.",
    "- اذكر الإجابة الصحيحة بنفس نصها داخل الجملة.",
    "- ما تذكرش أي اختيارات تانية غير إجابة الطالب والإجابة الصحيحة.",
    "- ما تذكرش الذكاء الاصطناعي ولا إنك نموذج أو برنامج.",
    "- ما تخترعش معلومة مش متأكد منها؛ لو الشرح مش واضح من السؤال، اكتفي بتثبيت الإجابة الصحيحة وسبب بسيط وآمن.",
  ].join("\n");
}

/** Reject generated text that breaks the contract; "" means unusable. */
export function sanitizeGeneratedExplanation(raw: string | null | undefined): string {
  const text = String(raw || "").trim();
  if (!text) return "";
  if (/ذكاء اصطناعي|نموذج لغوي|كمساعد/.test(text)) return "";
  const sentence = oneSentence(text);
  if (sentence.length < 10) return "";
  return sentence;
}
