import { NextResponse } from "next/server";
import { generateThrottleError, requireMayGenerateInFolder } from "@/lib/generate-access";
import {
  addQuestions,
  getCardsByFolder,
  getDb,
  getQuestionsByFolder,
  getSourcesByFolder,
  getWordsByFolder,
} from "@/lib/db";
import { generateMoreQuestions } from "@/lib/gemini";
import { enqueueForVerification } from "@/lib/content-verify";
import { reserveAiCall } from "@/lib/quotas";
import type { Folder } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      folderId?: string;
      count?: number;
      saveImmediately?: boolean;
      pages?: number[];
    };

    if (!body.folderId) {
      return NextResponse.json({ error: "معرف المجلد مطلوب" }, { status: 400 });
    }
    const gate = await requireMayGenerateInFolder(body.folderId, request);
    if (gate.error || !gate.parent) return gate.error!;
    const parent = gate.parent;
    const throttled = generateThrottleError(gate.access);
    if (throttled) return throttled;
    const quotaErr = reserveAiCall(parent);
    if (quotaErr) return NextResponse.json({ error: quotaErr }, { status: 429 });

    const db = getDb();
    const folder = db
      .prepare("SELECT * FROM folders WHERE id = ?")
      .get(body.folderId) as unknown as Folder | undefined;

    if (!folder) {
      return NextResponse.json({ error: "المجلد غير موجود" }, { status: 404 });
    }

    const pagesFilter =
      Array.isArray(body.pages) && body.pages.length > 0
        ? body.pages.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 5000)
        : undefined;

    const sources = getSourcesByFolder(folder.id);
    const words = getWordsByFolder(folder.id, true, pagesFilter);
    const cards = getCardsByFolder(folder.id, true, pagesFilter);
    const existingQs = getQuestionsByFolder(folder.id, true);

    const contextPieces: string[] = [];
    if (sources.length > 0 && (!pagesFilter || pagesFilter.length === 0)) {
      contextPieces.push(
        "ملخصات الدروس:\n" + sources.map((s) => `- ${s.source_name}: ${s.summary_text}`).join("\n")
      );
    }
    if (words.length > 0) {
      contextPieces.push(
        "الكلمات الإنجليزية:\n" +
          words
            .map(
              (w) =>
                `${w.source_page ? `[ص ${w.source_page}] ` : ""}${w.word} (${w.meaning_ar}) — ${w.example_en}`
            )
            .join("\n")
      );
    }
    if (cards.length > 0) {
      contextPieces.push(
        "بطاقات المفاهيم:\n" +
          cards
            .map((c) => `${c.source_page ? `[ص ${c.source_page}] ` : ""}س: ${c.front}\nج: ${c.back}`)
            .join("\n\n")
      );
    }

    const contextText = contextPieces.join("\n\n");
    if (!contextText.trim()) {
      return NextResponse.json(
        { error: "هذا المجلد فارغ. أضف كلمات أو بطاقات أو ملف درس أولاً." },
        { status: 400 }
      );
    }

    const singlePositivePage =
      pagesFilter && pagesFilter.length === 1 && pagesFilter[0] > 0 ? pagesFilter[0] : null;

    const generated = await generateMoreQuestions({
      subjectType: folder.subject_type,
      gradeLevel: folder.grade_level,
      contextText,
      existingPrompts: existingQs.map((q) => q.prompt),
      count: body.count || 8,
      defaultPage: singlePositivePage,
    });

    if (body.saveImmediately) {
      const saved = addQuestions(folder.id, generated.questions);
      enqueueForVerification("questions", saved.map((q) => q.id));
      return NextResponse.json({ questions: saved, saved: true });
    }

    return NextResponse.json({ questions: generated.questions, saved: false });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر توليد الأسئلة" },
      { status: 500 }
    );
  }
}
