/**
 * Lesson explanatory summary ("ملخص الدرس"): pure helpers shared by the app and the one-off
 * generation script. Keep this file free of app imports and of non-erasable TypeScript syntax
 * (no enums, no parameter properties) so Node can run it directly with type stripping.
 */

/** Every subject gets a lesson summary; the prompt and the labels depend on the summary kind. */
export const SUMMARY_SUBJECTS = ["math", "english", "arabic", "science", "social", "other"] as const;

export type SummaryKind = "math" | "english" | "arabic" | "religion" | "science" | "social" | "other";

/** Religion lives under subject_type "arabic" in the app, so it is told apart by the subject folder's name. */
export function resolveSummaryKind(subjectType: string, subjectName: string): SummaryKind {
  const name = String(subjectName || "");
  if (subjectType === "arabic" && /الدين|دينية|إسلام|اسلام|قرآن|قران/.test(name)) return "religion";
  if (subjectType === "math" || subjectType === "english" || subjectType === "arabic" || subjectType === "science" || subjectType === "social") {
    return subjectType;
  }
  return "other";
}

/** Minimum amount of lesson material (characters) needed before a summary is worth generating. */
export function minContextChars(kind: SummaryKind): number {
  return kind === "math" ? 200 : 260;
}

/**
 * Units are eligible when they are leaf units OR container units that also hold direct study items.
 */
export function isUnitEligibleForSummary(input: {
  kind: string;
  subject_type: string;
  hasChildren: boolean;
  directItems: number;
}): boolean {
  return (
    input.kind === "unit" &&
    (SUMMARY_SUBJECTS as readonly string[]).includes(input.subject_type) &&
    (!input.hasChildren || input.directItems > 0)
  );
}

export const SUMMARY_KIND_LABELS: Record<
  SummaryKind,
  { subject: string; rules: string; examples: string; exampleWord: string; answer: string; vocab: string }
> = {
  math: { subject: "الرياضيات", rules: "القواعد والقوانين", examples: "أمثلة محلولة خطوة بخطوة", exampleWord: "مثال", answer: "الناتج", vocab: "كلمات مهمة" },
  english: { subject: "اللغة الإنجليزية", rules: "القواعد والتراكيب المهمة", examples: "جمل ومواقف للتطبيق", exampleWord: "جملة", answer: "خلّي بالك", vocab: "الكلمات المهمة ومعناها" },
  arabic: { subject: "اللغة العربية", rules: "الأفكار الرئيسية", examples: "أمثلة وعبارات مهمة من الدرس", exampleWord: "مثال", answer: "الفكرة", vocab: "معاني الكلمات" },
  religion: { subject: "التربية الدينية الإسلامية", rules: "أهم ما نتعلمه", examples: "أمثلة وقصص من الدرس", exampleWord: "مثال", answer: "الدرس المستفاد", vocab: "معاني الكلمات" },
  science: { subject: "العلوم", rules: "حقائق مهمة", examples: "أمثلة من حياتك", exampleWord: "مثال", answer: "نتعلّم أن", vocab: "مصطلحات علمية" },
  social: { subject: "الدراسات الاجتماعية", rules: "معلومات مهمة", examples: "أمثلة من حياتنا", exampleWord: "مثال", answer: "نتعلّم أن", vocab: "كلمات ومصطلحات" },
  other: { subject: "المادة", rules: "معلومات مهمة", examples: "أمثلة من حياتنا", exampleWord: "مثال", answer: "نتعلّم أن", vocab: "كلمات ومصطلحات" },
};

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
export interface SummaryVocab {
  word: string;
  meaning: string;
  example: string;
}
export interface LessonSummaryContent {
  /** Absent on the first (math-only) summaries, which are treated as "math". */
  kind?: SummaryKind;
  idea: string;
  /** Key words with meaning (all subjects except math). */
  vocab?: SummaryVocab[];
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
  vocab?: Array<{ word: string; meaning_ar?: string; example_en?: string }>;
}): string {
  const parts: string[] = [];
  if (input.chunks.length > 0) {
    parts.push(
      "ملخصات صفحات الكتاب المرتبطة بالدرس:\n" +
        input.chunks.map((c) => `(ص ${c.from}-${c.to}): ${c.text}`).join("\n\n")
    );
  }
  if (input.vocab && input.vocab.length > 0) {
    parts.push(
      "كلمات الدرس:\n" +
        input.vocab
          .slice(0, 40)
          .map((w) => `${w.word}${w.meaning_ar ? ` = ${w.meaning_ar}` : ""}${w.example_en ? ` (${w.example_en})` : ""}`)
          .join("\n")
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

function buildMathPrompt(params: { title: string; gradeLevel: string; contextText: string }): string {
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
- لتمييز أهم مصطلح أو كلمة مفتاحية في الفقرة (من 1 إلى 3 في الفقرة) ضعها بين نجمتين هكذا: **الكتلة**. لا تستخدم أي ماركداون آخر (لا # ولا جداول ولا قوائم).
- لو في تحويل بين وحدات أو تسلسل قصير اكتبه وحده في سطر مستقل بين backtick هكذا: \`طن ← كيلوغرام ← جرام\`. ولو في اختصارات اكتبها في قاعدة اسمها «الاختصارات» وكل اختصار في سطر هكذا: كجم = كيلوغرام.

محتوى الدرس:
${params.contextText}`;
}


function isPrimaryGrade(gradeLevel: string): boolean {
  return /ابتدائي|KG|روضة|حضانة/.test(gradeLevel || "");
}

const KIND_SPECS: Record<Exclude<SummaryKind, "math">, string> = {
  english: `المادة: اللغة الإنجليزية، وأنت تشرح بالعربية البسيطة. الكلمات والجمل الإنجليزية تُكتب بالإنجليزية كما هي في محتوى الدرس بإملاء صحيح تماماً.

المطلوب (JSON فقط):
1) idea: فقرتان قصيرتان بالعربية (افصل بينهما بسطر فارغ): موضوع الدرس وعن إيه، وليه الكلمات والجمل دي هتفيدك في حياتك. ابدأ بسؤال لطيف.
2) vocab: من 6 إلى 12 كلمة أساسية من الدرس (من «كلمات الدرس» أو البطاقات). لكل كلمة: word (بالإنجليزية) و meaning (معناها بالعربية بكلمة أو كلمتين) و example (جملة إنجليزية قصيرة وبسيطة، ويفضل أن تكون من الدرس).
3) rules: النقطة النحوية أو التراكيب المهمة في الدرس (من 1 إلى 4) إن وُجدت. لكل واحدة: name (اسمها بالعربية مع اسمها الإنجليزي) و statement (شرح بسيط بالعربية لطريقة استخدامها مع مثال إنجليزي). لو الدرس ليس فيه قاعدة نحوية فاكتب أهم الجمل والتعبيرات المفيدة فيه.
4) examples: من 3 إلى 4 جمل أو مواقف للتطبيق. لكل واحد: problem (الجملة بالإنجليزية) و steps (مصفوفة من سطر أو سطرين: ترجمتها بالعربية وتنبيه على الكلمة المهمة) و answer (ملحوظة قصيرة واحدة بالعربية).
5) mistakes: من 3 إلى 4 أخطاء شائعة يقع فيها الطفل المصري في هذا الدرس (إملاء كلمة، ترتيب الكلمات، حرف s مع he/she/it، نطق...). لكل خطأ: mistake و correction.
6) check: من 4 إلى 5 أسئلة سريعة (معنى كلمة، أكمل الجملة، رتب الكلمات، اختر الصح). لكل سؤال: question و answer (الإجابة مع سطر يوضحها).`,
  arabic: `المادة: اللغة العربية (قراءة أو استماع أو نص شعري أو قواعد).

المطلوب (JSON فقط):
1) idea: فقرتان قصيرتان (افصل بينهما بسطر فارغ): عن ماذا يتحدث الدرس أو النص (القصة أو القصيدة أو القاعدة) بكلمات بسيطة، وما الذي سنتعلمه منه. ابدأ بسؤال لطيف.
2) vocab: من 5 إلى 10 كلمات صعبة أو مهمة من الدرس. لكل كلمة: word و meaning (معناها ببساطة) و example (جملة قصيرة سهلة تستخدم الكلمة).
3) rules: الأفكار الرئيسية للدرس (من 3 إلى 6)، ولو في الدرس قاعدة لغوية (نحو أو إملاء أو أسلوب) فاكتبها بمثال. لكل واحدة: name (عنوان قصير) و statement (شرح بجملتين أو ثلاث).
4) examples: من 2 إلى 4 عبارات أو أبيات أو مواقف مهمة وردت في محتوى الدرس فقط. لكل واحد: problem (العبارة أو البيت كما ورد) و steps (مصفوفة من سطر أو سطرين تشرح معناها ببساطة) و answer (القيمة أو الدرس المستفاد في جملة قصيرة).
5) mistakes: من 3 إلى 4 أخطاء شائعة يقع فيها الأطفال في هذا الدرس (فهم معنى كلمة، همزة القطع والوصل، التاء المربوطة والمفتوحة، ...) مرتبطة بمحتواه. لكل خطأ: mistake و correction.
6) check: من 4 إلى 5 أسئلة سريعة (معنى كلمة، فكرة النص، إكمال، اختر الصح). لكل سؤال: question و answer (الإجابة مع سطر يوضحها).`,
  religion: `المادة: التربية الدينية الإسلامية (قرآن وحديث وسيرة وعقيدة وعبادات وأخلاق).

قواعد الدقة الدينية (إلزامية، وأي مخالفة تُعد خطأ جسيماً):
- لا تؤلف آية ولا حديثاً ولا قصة ولا حكماً شرعياً. اكتب فقط ما ورد في محتوى الدرس.
- الآية تُكتب حرفياً كما وردت في محتوى الدرس بين ﴿ ﴾ مع اسم السورة. والحديث يُكتب حرفياً كما ورد بين « » مع اسم الراوي إن ورد في المحتوى.
- لا تكمل آية من ذاكرتك، ولا تذكر رقم آية أو راوي حديث أو درجته إلا إذا كان مكتوباً في المحتوى.
- إن لم يرد دليل في المحتوى فاشرح المعنى بكلمات بسيطة بدون أي اقتباس.
- اذكر "ﷺ" بعد اسم النبي، و"عليه السلام" بعد الأنبياء، و"رضي الله عنه" بعد الصحابي، وبأدب.

المطلوب (JSON فقط):
1) idea: فقرتان قصيرتان (افصل بينهما بسطر فارغ): عن ماذا يتحدث الدرس، وما الذي نتعلمه ونعمله. ابدأ بسؤال لطيف.
2) vocab: من 4 إلى 10 كلمات أو مصطلحات مهمة من الدرس. لكل كلمة: word و meaning (معناها ببساطة) و example (جملة قصيرة تستخدمها، أو اتركها فارغة إن لم تكن مناسبة).
3) rules: أهم ما نتعلمه في الدرس (من 3 إلى 6) مع الدليل إن وُجد في المحتوى. لكل واحدة: name (عنوان قصير) و statement (شرح بجملتين أو ثلاث).
4) examples: من 1 إلى 3 أمثلة أو مواقف أو أجزاء من القصة وردت في المحتوى فقط. لكل واحد: problem (الموقف أو المثال) و steps (مصفوفة من سطر أو سطرين تشرحه) و answer (الدرس المستفاد في جملة قصيرة).
5) mistakes: من 2 إلى 4 أخطاء أو مفاهيم خاطئة شائعة عند الأطفال في هذا الدرس مرتبطة بمحتواه. لكل خطأ: mistake و correction.
6) check: من 3 إلى 5 أسئلة سريعة. لكل سؤال: question و answer (الإجابة مع سطر يوضحها).`,
  science: `المادة: العلوم.

المطلوب (JSON فقط):
1) idea: فقرتان قصيرتان (افصل بينهما بسطر فارغ): المفهوم الأساسي في الدرس بكلمات بسيطة جداً ومثال من حياة الطفل (البيت، الحديقة، الشارع، المطبخ). ابدأ بسؤال لطيف.
2) vocab: من 4 إلى 8 مصطلحات علمية مهمة من الدرس. لكل مصطلح: word و meaning (تعريف بسيط جداً) و example (جملة قصيرة تستخدمه).
3) rules: الحقائق المهمة في الدرس (من 3 إلى 6) كما وردت في المحتوى. لكل واحدة: name (عنوان قصير) و statement (الحقيقة بجملتين أو ثلاث).
4) examples: من 2 إلى 4 أمثلة من حياة الطفل اليومية تدعم الدرس ولا تخرج عن محتواه. لكل مثال: problem (الموقف أو المثال) و steps (مصفوفة من سطر إلى ثلاثة تشرح العلم وراءه ببساطة) و answer (جملة قصيرة تبدأ بـ "نتعلم أن").
5) mistakes: من 3 إلى 4 مفاهيم خاطئة شائعة عند الأطفال في هذا الدرس مرتبطة بمحتواه. لكل واحد: mistake و correction.
6) check: من 4 إلى 5 أسئلة سريعة (اختر الصح، ماذا يحدث، لماذا، أعطِ مثالاً). لكل سؤال: question و answer (الإجابة مع سطر يوضحها).`,
  social: `المادة: الدراسات الاجتماعية.

المطلوب (JSON فقط):
1) idea: فقرتان قصيرتان (افصل بينهما بسطر فارغ): عن ماذا يتحدث الدرس بكلمات بسيطة جداً ومثال من حياة الطفل (بيته، مدرسته، حيّه، مدينته). ابدأ بسؤال لطيف.
2) vocab: من 4 إلى 8 كلمات أو مصطلحات مهمة من الدرس. لكل كلمة: word و meaning (تعريف بسيط جداً) و example (جملة قصيرة تستخدمها).
3) rules: المعلومات والحقائق المهمة في الدرس (من 3 إلى 6) كما وردت في المحتوى (أسماء وأماكن وتواريخ وأرقام لا تكتبها إلا إذا وردت في المحتوى). لكل واحدة: name (عنوان قصير) و statement (الفكرة بجملتين أو ثلاث).
4) examples: من 2 إلى 4 أمثلة من حياة الطفل أو من البيئة حوله تدعم الدرس ولا تخرج عن محتواه. لكل مثال: problem (الموقف أو المثال) و steps (مصفوفة من سطر إلى ثلاثة تشرحه) و answer (جملة قصيرة تبدأ بـ "نتعلم أن").
5) mistakes: من 3 إلى 4 أخطاء أو مفاهيم خاطئة شائعة عند الأطفال في هذا الدرس مرتبطة بمحتواه. لكل واحد: mistake و correction.
6) check: من 4 إلى 5 أسئلة سريعة (اختر الصح، أكمل، لماذا، أين). لكل سؤال: question و answer (الإجابة مع سطر يوضحها).`,
  other: "",
};
KIND_SPECS.other = KIND_SPECS.social.replace("المادة: الدراسات الاجتماعية.", "المادة: مادة دراسية عامة.");

function buildGeneralPrompt(params: { title: string; gradeLevel: string; contextText: string; kind: Exclude<SummaryKind, "math"> }): string {
  const grade = params.gradeLevel || "المرحلة الابتدائية";
  const primary = isPrimaryGrade(params.gradeLevel);
  const audience = primary
    ? `طفل في (${grade}) عمره حوالي تسع سنوات`
    : `طالب في (${grade})`;
  const style = primary
    ? `أسلوب الكتابة (مهم جداً لأن القارئ طفل صغير):
- عربية مبسطة جداً (مصرية خفيفة ومفهومة)، وجمل قصيرة لا تزيد عن 12 كلمة تقريباً، وكلمات سهلة بدل الصعبة.
- أمثلة قريبة من حياة الطفل: البيت والمدرسة والأكل واللعب والأسرة والشارع.
- نبرة ودودة ومشجعة، وممكن تبدأ بسؤال لطيف.`
    : `أسلوب الكتابة: عربية واضحة ومبسطة تناسب المرحلة، بنبرة معلم يشرح لطالب أمامه، وجمل قصيرة وأمثلة من حياته.`;
  return `أنت معلم مصري ودود وصبور تشرح لـ${audience}. مهمتك أن تكتب "ملخص شرح" للدرس "${params.title}" يجعل الطفل يفهم الدرس فهماً حقيقياً ويحبه، وليس مجرد حفظ بطاقات.

اعتمد فقط على محتوى الدرس أدناه (ملخصات صفحات الكتاب، كلمات الدرس، بطاقات وأسئلة الدرس). لا تضف معلومات أو كلمات أو آيات أو أحاديث من خارجه، ولا تخلط به درساً آخر. لو المحتوى قليل فاكتب عدداً أقل من العناصر بدل أن تخترع.

${style}
- لتمييز أهم مصطلح أو كلمة مفتاحية (من 1 إلى 3 في الفقرة) ضعها بين نجمتين هكذا: **الكتلة**. لا تستخدم أي ماركداون آخر (لا # ولا جداول ولا قوائم) ولا LaTeX.
- الكلمات والجمل الإنجليزية (إن وُجدت) تُكتب بين علامتي backtick هكذا: \`apple\`، وما عداها يُكتب بدون backtick.

${KIND_SPECS[params.kind]}

محتوى الدرس:
${params.contextText}`;
}

export function buildSummaryPrompt(params: {
  title: string;
  gradeLevel: string;
  contextText: string;
  kind?: SummaryKind;
}): string {
  const kind = params.kind || "math";
  if (kind === "math") return buildMathPrompt(params);
  return buildGeneralPrompt({ ...params, kind });
}

/** Response schema in Gemini REST form (plain strings so this file needs no SDK import). */
export const SUMMARY_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    idea: { type: "STRING" },
    vocab: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { word: { type: "STRING" }, meaning: { type: "STRING" }, example: { type: "STRING" } },
        required: ["word", "meaning"],
      },
    },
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
export function normalizeSummary(raw: unknown, kind: SummaryKind = "math"): LessonSummaryContent | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const math = kind === "math";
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
    .filter((x) => (math ? x.problem && x.steps.length > 0 && x.answer : x.problem && (x.steps.length > 0 || x.answer)))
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
  const vocab = math
    ? []
    : list(r.vocab)
        .map((x) => x as Record<string, unknown>)
        .map((x) => ({ word: str(x?.word, 80), meaning: str(x?.meaning, 300), example: str(x?.example, 300) }))
        .filter((x) => x.word && x.meaning)
        .slice(0, 12);
  if (!idea || rules.length === 0 || check.length < 3) return null;
  if (math ? examples.length < 2 : examples.length < 1) return null;
  const out: LessonSummaryContent = { idea, rules, examples, mistakes, check };
  if (!math) {
    out.kind = kind;
    if (vocab.length > 0) out.vocab = vocab;
  }
  return out;
}

/** Arabic text reduced to bare letters so a quote can be matched regardless of vowel marks or spelling variants. */
export function foldArabic(text: string): string {
  return String(text || "")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\u0621-\u063A\u0641-\u064Aa-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function summaryTexts(c: LessonSummaryContent): string[] {
  return [
    c.idea,
    ...(c.vocab || []).flatMap((v) => [v.meaning, v.example]),
    ...c.rules.map((r) => r.statement),
    ...c.examples.flatMap((e) => [e.problem, ...e.steps, e.answer]),
    ...c.mistakes.flatMap((m) => [m.mistake, m.correction]),
    ...c.check.flatMap((q) => [q.question, q.answer]),
  ];
}

/**
 * Religion safeguard: every quoted verse (﴿ ﴾) or hadith (« ») must appear in the lesson material.
 * Returns the quotes that do not (empty array = all quotes are grounded).
 */
export function findUngroundedQuotes(c: LessonSummaryContent, contextText: string): string[] {
  const haystack = ` ${foldArabic(contextText)} `;
  const bad: string[] = [];
  for (const t of summaryTexts(c)) {
    for (const m of t.matchAll(/[﴿«]([^﴾»]+)[﴾»]/g)) {
      const quote = m[1];
      const pieces = quote.split(/\.\.\.|…/).map((x) => foldArabic(x)).filter((x) => x.length >= 8);
      if (pieces.some((p) => !haystack.includes(p))) bad.push(quote.trim());
    }
  }
  return bad;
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
  return summaryTexts(c).flatMap((t) => findArithmeticErrors(t));
}
