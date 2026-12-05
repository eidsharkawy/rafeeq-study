import { Type } from "@google/genai";
import { getDb, libraryIdForChild } from "./db";
import { gradeLibraryId, isLibraryOwnerId } from "./grades";
import {
  GeminiQuotaError,
  generateContentWithRetry,
  getConfiguredApiKeys,
  getSmartModel,
} from "./gemini";
import {
  ensureScienceLabSchema,
  upsertScienceLab,
  type ScienceLabCheck,
  type ScienceLabStep,
} from "./science-lab";
import type { Folder } from "./types";

const UNSAFE_MATERIAL_PATTERNS = [
  /كبريت|ولاعة|شعلة|لهب|نار|موقد|بوتاجاز|شمعة|شمع/i,
  /(?:^|[^\p{L}])(?:ال)?كلور(?:كس)?(?=$|[^\p{L}])|مبيض|ماء النار|حمض|أحماض|قلويات كاوية|صودا كاوية|منظفات كيميائية|فلاش/iu,
  /سكين حاد|شفرة|موس|مشرط|زجاج مكسور/i,
  /كهرباء المنزل|فيشة|مقبس كهرب|تيار منزلي|سلك عاري/i,
  /تذوق مجهول|تذوّق/i,
];

const LAB_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    goal: { type: Type.STRING },
    tools: { type: Type.ARRAY, items: { type: Type.STRING } },
    steps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          adult: { type: Type.BOOLEAN },
        },
        required: ["text"],
      },
    },
    observe: { type: Type.STRING },
    explanation: { type: Type.STRING },
    safety_note: { type: Type.STRING },
    needs_adult: { type: Type.BOOLEAN },
    predict_prompt: { type: Type.STRING },
    predict_reveal: { type: Type.STRING },
    checks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          prompt: { type: Type.STRING },
          options: { type: Type.ARRAY, items: { type: Type.STRING } },
          correct: { type: Type.STRING },
          explanation: { type: Type.STRING },
        },
        required: ["prompt", "options", "correct", "explanation"],
      },
    },
  },
  required: [
    "title",
    "goal",
    "tools",
    "steps",
    "observe",
    "explanation",
    "safety_note",
    "needs_adult",
    "predict_prompt",
    "predict_reveal",
    "checks",
  ],
};

function hasTable(name: string): boolean {
  const row = getDb()
    .prepare("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(name) as { ok?: number } | undefined;
  return Boolean(row?.ok);
}

function isUnsafeLabText(parts: string[]): boolean {
  const joined = parts.join(" ");
  return UNSAFE_MATERIAL_PATTERNS.some((re) => re.test(joined));
}

function gatherLessonContext(
  unit: Folder,
  chapterId: string,
  subjectId: string
): { text: string; sourcePages: string; bookId: string } {
  const d = getDb();
  const cards = d
    .prepare("SELECT front, back, source_page FROM study_cards WHERE folder_id = ? ORDER BY source_page, created_at LIMIT 24")
    .all(unit.id) as Array<{ front: string; back: string; source_page: number | null }>;
  const questions = d
    .prepare("SELECT prompt, correct_answer, explanation_ar, source_page FROM questions WHERE folder_id = ? ORDER BY source_page, created_at LIMIT 20")
    .all(unit.id) as Array<{
    prompt: string;
    correct_answer: string;
    explanation_ar: string;
    source_page: number | null;
  }>;

  const summaryRow = hasTable("lesson_summaries")
    ? (d.prepare("SELECT content_json FROM lesson_summaries WHERE folder_id = ?").get(unit.id) as
        | { content_json?: string }
        | undefined)
    : undefined;

  const pageNums = [
    ...cards.map((c) => c.source_page).filter((p): p is number => typeof p === "number" && p > 0),
    ...questions.map((q) => q.source_page).filter((p): p is number => typeof p === "number" && p > 0),
  ];
  const minPage = pageNums.length ? Math.min(...pageNums) : 0;
  const maxPage = pageNums.length ? Math.max(...pageNums) : 0;
  const sourcePages =
    minPage > 0 ? (minPage === maxPage ? String(minPage) : `${minPage}-${maxPage}`) : "";

  const parts: string[] = [];
  if (summaryRow?.content_json) {
    parts.push(`ملخص الدرس:\n${summaryRow.content_json.slice(0, 2200)}`);
  }
  if (cards.length > 0) {
    parts.push(
      "بطاقات الدرس:\n" +
        cards.map((c) => `- ${c.front}: ${c.back}`).join("\n").slice(0, 2500)
    );
  }
  if (questions.length > 0) {
    parts.push(
      "أسئلة الدرس:\n" +
        questions
          .map((q) => `- ${q.prompt} => ${q.correct_answer}${q.explanation_ar ? ` (${q.explanation_ar})` : ""}`)
          .join("\n")
          .slice(0, 2000)
    );
  }

  let bookId = "";
  if (hasTable("book_pages") && minPage > 0) {
    const pageRows = d
      .prepare("SELECT book_id, page, text FROM book_pages WHERE page BETWEEN ? AND ? ORDER BY page LIMIT 12")
      .all(minPage, maxPage) as Array<{ book_id: string; page: number; text: string }>;
    if (pageRows.length > 0) {
      bookId = pageRows[0].book_id || "";
      parts.push(
        "نص الكتاب:\n" +
          pageRows.map((p) => `[ص ${p.page}] ${p.text.slice(0, 700)}`).join("\n").slice(0, 3500)
      );
    }
  }

  // Fallback to chapter/unit lesson_sources summary only if unit cards/questions/book_pages are sparse
  if (parts.join("").trim().length < 80) {
    const scopeIds = Array.from(new Set([unit.id, chapterId, subjectId].filter(Boolean)));
    const ph = scopeIds.map(() => "?").join(",");
    const srcRows = d
      .prepare(`SELECT source_name, summary_text FROM lesson_sources WHERE folder_id IN (${ph}) ORDER BY created_at DESC LIMIT 3`)
      .all(...scopeIds) as Array<{ source_name: string; summary_text: string }>;
    for (const sr of srcRows) {
      if (sr.summary_text?.trim()) {
        parts.push(`مصدر (${sr.source_name}):\n${sr.summary_text.slice(0, 2200)}`);
      }
    }
  }

  return { text: parts.join("\n\n").trim(), sourcePages, bookId };
}

function resolveLibraryId(folder: Folder, subject: Folder | null): string {
  const ownerId = (subject?.child_id || folder.child_id || "").trim();
  if (isLibraryOwnerId(ownerId)) return ownerId;
  const fromChild = libraryIdForChild(ownerId);
  if (fromChild) return fromChild;
  const grade = (subject?.grade_level || folder.grade_level || "").trim();
  return gradeLibraryId(grade) || ownerId || "";
}

function findRootSubject(folder: Folder): Folder | null {
  const d = getDb();
  let cur: Folder | undefined = folder;
  let guard = 0;
  while (cur && guard++ < 10) {
    if (cur.kind === "subject") return cur;
    if (!cur.parent_id) break;
    cur = d.prepare("SELECT * FROM folders WHERE id = ?").get(cur.parent_id) as unknown as Folder | undefined;
  }
  return folder.subject_type === "science" ? folder : null;
}

function findLeafUnits(rootFolderId: string): Array<{ unit: Folder; chapterId: string }> {
  const all = getDb().prepare("SELECT * FROM folders ORDER BY sort_order ASC, created_at ASC").all() as unknown as Folder[];
  const byParent = new Map<string, Folder[]>();
  const byId = new Map<string, Folder>();
  for (const f of all) {
    byId.set(f.id, f);
    if (!f.parent_id) continue;
    const arr = byParent.get(f.parent_id) || [];
    arr.push(f);
    byParent.set(f.parent_id, arr);
  }
  const leaves: Array<{ unit: Folder; chapterId: string }> = [];
  const walk = (id: string, parentChapterId: string) => {
    const node = byId.get(id);
    if (!node || node.subject_type !== "science") return;
    const kids = byParent.get(id) || [];
    if (node.kind === "unit" && kids.length === 0) {
      leaves.push({ unit: node, chapterId: parentChapterId });
      return;
    }
    const nextChapter = node.kind === "unit" ? node.id : parentChapterId;
    for (const k of kids) walk(k.id, nextChapter);
  };
  walk(rootFolderId, "");
  return leaves;
}

export interface MaybeGenerateLabsResult {
  generated: number;
  skippedExisting: number;
  skippedEmpty: number;
  skipped?: "no_ai" | "not_science";
}

/**
 * Generates missing science labs for leaf lessons under a science folder via Gemini.
 * Safe to invoke after book uploads: silently skips with `{ skipped: "no_ai" }` when
 * Gemini keys are absent or quota is exhausted.
 */
export async function maybeGenerateScienceLabs(folderId: string): Promise<MaybeGenerateLabsResult> {
  ensureScienceLabSchema();
  const d = getDb();
  const folder = d.prepare("SELECT * FROM folders WHERE id = ?").get(folderId) as unknown as Folder | undefined;
  if (!folder || folder.subject_type !== "science") {
    return { generated: 0, skippedExisting: 0, skippedEmpty: 0, skipped: "not_science" };
  }

  if (getConfiguredApiKeys().length === 0) {
    return { generated: 0, skippedExisting: 0, skippedEmpty: 0, skipped: "no_ai" };
  }

  const subject = findRootSubject(folder);
  const subjectFolderId = subject?.id || folder.id;
  const leaves = findLeafUnits(folderId);
  if (leaves.length === 0) {
    return { generated: 0, skippedExisting: 0, skippedEmpty: 0 };
  }

  const existingRows = d
    .prepare("SELECT unit_folder_id FROM science_labs WHERE subject_folder_id = ?")
    .all(subjectFolderId) as Array<{ unit_folder_id: string }>;
  const existingSet = new Set(existingRows.map((r) => r.unit_folder_id));

  let generated = 0;
  let skippedExisting = 0;
  let skippedEmpty = 0;

  for (const { unit, chapterId } of leaves) {
    if (existingSet.has(unit.id)) {
      skippedExisting += 1;
      continue;
    }

    const ctx = gatherLessonContext(unit, chapterId, subjectFolderId);
    if (ctx.text.length < 60) {
      skippedEmpty += 1;
      continue;
    }

    const prompt = `أنت معلم علوم عربي تصمم تجربة عملية واحدة آمنة وبسيطة لطفل في (${unit.grade_level || "المرحلة الدراسية"}) لدرس "${unit.name}".
استند فقط إلى محتوى الدرس التالي:
${ctx.text.slice(0, 5000)}

قواعد صارمة:
1) أدوات منزلية آمنة فقط (ماء، أكواب، ثلج، ورق، بالون، كشاف، مسطرة، تربة، بذور، ملعقة، مرآة...).
2) ممنوع تماماً: النار، الشموع، البوتاجاز، المبيضات/الكلور، الأحماض، المنظفات الكيميائية، السكاكين الحادة، كهرباء المنزل، أو تذوق أي مواد مجهولة.
3) ضع needs_adult=true وأشر للخطوة بـ adult=true إذا تضمنت ماءً دافئاً أو الخروج للشمس أو استخدام مقص أطفال.
4) أجب بالعربية الواضحة المناسبة لعمر الطالب، مع خطوة توقع قبل كشف النتيجة، و2 إلى 3 أسئلة اختيار من متعدد (تأكد أن correct مطابق نصياً لأحد عناصر options).`;

    try {
      const { text } = await generateContentWithRetry(
        getSmartModel(),
        {
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          config: {
            responseMimeType: "application/json",
            responseSchema: LAB_SCHEMA,
          },
        },
        30000
      );
      if (!text) continue;

      const parsed = JSON.parse(text) as {
        title?: string;
        goal?: string;
        tools?: string[];
        steps?: ScienceLabStep[];
        observe?: string;
        explanation?: string;
        safety_note?: string;
        needs_adult?: boolean;
        predict_prompt?: string;
        predict_reveal?: string;
        checks?: ScienceLabCheck[];
      };

      const title = String(parsed.title || "").trim();
      const goal = String(parsed.goal || "").trim();
      const tools = Array.isArray(parsed.tools) ? parsed.tools.map((t) => String(t || "").trim()).filter(Boolean) : [];
      const steps = Array.isArray(parsed.steps)
        ? parsed.steps
            .map((s) => ({ text: String(s?.text || "").trim(), ...(s?.adult ? { adult: true } : {}) }))
            .filter((s) => s.text.length > 0)
        : [];
      const observe = String(parsed.observe || "").trim();
      const explanation = String(parsed.explanation || "").trim();
      const safetyNote = String(parsed.safety_note || "").trim();
      const predictPrompt = String(parsed.predict_prompt || "").trim();
      const predictReveal = String(parsed.predict_reveal || "").trim();
      const checks = (Array.isArray(parsed.checks) ? parsed.checks : [])
        .map((c) => {
          const opts = Array.isArray(c?.options) ? c.options.map((o) => String(o || "").trim()).filter(Boolean) : [];
          const cor = String(c?.correct || "").trim();
          return {
            prompt: String(c?.prompt || "").trim(),
            options: opts,
            correct: opts.includes(cor) ? cor : opts[0] || "",
            explanation: String(c?.explanation || "").trim(),
          };
        })
        .filter((c) => c.prompt && c.options.length >= 2 && c.correct)
        .slice(0, 3);

      if (!title || !goal || tools.length === 0 || steps.length < 2 || !observe || !explanation || checks.length < 2) {
        continue;
      }
      if (isUnsafeLabText([title, goal, ...tools, ...steps.map((s) => s.text), safetyNote])) {
        continue;
      }

      const needsAdult = Boolean(parsed.needs_adult) || steps.some((s) => s.adult);
      upsertScienceLab({
        library_id: resolveLibraryId(unit, subject),
        subject_folder_id: subjectFolderId,
        unit_folder_id: unit.id,
        chapter_folder_id: chapterId,
        title,
        goal,
        tools,
        steps,
        observe,
        explanation,
        safety_note: safetyNote || (needsAdult ? "تُنفذ هذه التجربة بإشراف شخص بالغ." : "استخدم أدوات المنزل برفق ونظف مكانك بعد التجربة."),
        needs_adult: needsAdult,
        predict_prompt: predictPrompt || "توقّع ماذا سيحدث قبل تنفيذ التجربة!",
        predict_reveal: predictReveal || observe,
        checks,
        sim: null,
        source_pages: ctx.sourcePages,
        book_id: ctx.bookId,
      });
      existingSet.add(unit.id);
      generated += 1;
    } catch (err) {
      if (err instanceof GeminiQuotaError) {
        return { generated, skippedExisting, skippedEmpty, skipped: "no_ai" };
      }
      if (err instanceof Error && /Gemini API|مفتاح/i.test(err.message)) {
        return { generated, skippedExisting, skippedEmpty, skipped: "no_ai" };
      }
      // Continue with remaining lessons if one lesson failed transiently
    }
  }

  return { generated, skippedExisting, skippedEmpty };
}
