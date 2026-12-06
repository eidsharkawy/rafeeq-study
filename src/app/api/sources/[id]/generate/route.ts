import { NextResponse } from "next/server";
import { addQuestions, addStudyCards, addVocabWords, getDb, getLessonSummary } from "@/lib/db";
import { generateThrottleError, requireMayGenerateInFolder } from "@/lib/generate-access";
import {
  extractEnglishContent,
  extractSubjectContent,
  GeminiQuotaError,
} from "@/lib/gemini";
import { folderSupportsSummary } from "@/lib/lesson-summary";
import { reserveAiCall } from "@/lib/quotas";
import { requireSourceAccess } from "@/lib/source-access";
import { queueFolderSummaries } from "@/lib/summary-queue";
import type { Folder } from "@/lib/types";
import { enqueueForVerification } from "@/lib/content-verify";
import { scienceLabEnabledFor } from "@/lib/science-lab";
import { maybeGenerateScienceLabs } from "@/lib/science-lab-ai";

export const runtime = "nodejs";

/** Generate words, cards, and questions from a saved PDF / image / text source summary. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const loaded = await requireSourceAccess(id, request);
  if (loaded.error) return loaded.error;
  const source = loaded.source!;
  const gate = await requireMayGenerateInFolder(source.folder_id, request);
  if (gate.error || !gate.parent) return gate.error!;
  const throttled = generateThrottleError(gate.access);
  if (throttled) return throttled;
  const quotaErr = reserveAiCall(gate.parent);
  if (quotaErr) return NextResponse.json({ error: quotaErr }, { status: 429 });

  const summary = (source.summary_text || "").trim();
  if (!summary) {
    return NextResponse.json({ error: "المصدر مفيهوش ملخص نقدر نولّد منه" }, { status: 400 });
  }

  const folder = getDb()
    .prepare("SELECT * FROM folders WHERE id = ?")
    .get(source.folder_id) as unknown as Folder | undefined;
  if (!folder) return NextResponse.json({ error: "المجلد غير موجود" }, { status: 404 });

  try {
    let wordsAdded = 0;
    let cardsAdded = 0;
    let questionsAdded = 0;

    if (folder.subject_type === "english") {
      const result = await extractEnglishContent({
        files: [],
        text: summary,
        gradeLevel: folder.grade_level,
        generateQuizCount: 8,
      });
      if (result.vocab_words?.length) {
        const w = addVocabWords(folder.id, result.vocab_words);
        wordsAdded = w.length;
        enqueueForVerification("vocab_words", w.map((x) => x.id));
      }
      if (result.study_cards?.length) {
        const c = addStudyCards(folder.id, result.study_cards);
        cardsAdded = c.length;
        enqueueForVerification("study_cards", c.map((x) => x.id));
      }
      if (result.questions?.length) {
        const q = addQuestions(folder.id, result.questions);
        questionsAdded = q.length;
        enqueueForVerification("questions", q.map((x) => x.id));
      }
    } else {
      const result = await extractSubjectContent({
        files: [],
        text: summary,
        subjectType: folder.subject_type,
        gradeLevel: folder.grade_level,
        generateQuizCount: 10,
      });
      if (result.study_cards?.length) {
        const c = addStudyCards(folder.id, result.study_cards);
        cardsAdded = c.length;
        enqueueForVerification("study_cards", c.map((x) => x.id));
      }
      if (result.questions?.length) {
        const q = addQuestions(folder.id, result.questions);
        questionsAdded = q.length;
        enqueueForVerification("questions", q.map((x) => x.id));
      }
    }

    if (wordsAdded + cardsAdded + questionsAdded === 0) {
      return NextResponse.json(
        { error: "ما قدرناش نطلع كلمات أو بطاقات أو أسئلة من المصدر ده. جرّب مصدر فيه ملخص أوضح." },
        { status: 422 }
      );
    }

    if (folder.subject_type === "science" && scienceLabEnabledFor(gate.parent)) {
      void (async () => {
        try {
          await maybeGenerateScienceLabs(folder.id);
        } catch (err) {
          console.error("[science-lab] background generate failed:", err);
        }
      })();
    }

    if (folderSupportsSummary(folder) && !getLessonSummary(folder.id)) {
      try {
        queueFolderSummaries([folder.id], {
          generatedBy: gate.access.isParent
            ? `parent:${gate.parent.id}`
            : `student:${gate.access.childId}`,
          parentId: gate.parent.id,
        });
      } catch (err) {
        console.error("[summary-queue] auto-queue failed:", err);
      }
    }

    return NextResponse.json({
      words: wordsAdded,
      cards: cardsAdded,
      questions: questionsAdded,
    });
  } catch (err) {
    const status = err instanceof GeminiQuotaError ? 429 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر التوليد من المصدر" },
      { status }
    );
  }
}
