import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireParentOwnsFolder } from "@/lib/auth";
import {
  addLessonMedia,
  getCardsByFolder,
  getDb,
  getQuestionsByFolder,
  getSourcesByFolder,
  getWordsByFolder,
} from "@/lib/db";
import { generateLessonAudioOverview } from "@/lib/gemini";
import { saveMediaBuffer } from "@/lib/media-storage";
import type { Folder } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      folderId?: string;
      pages?: number[];
      style?: "podcast" | "teacher";
      title?: string;
    };

    if (!body.folderId) {
      return NextResponse.json({ error: "معرف المجلد مطلوب" }, { status: 400 });
    }
    const { error } = await requireParentOwnsFolder(body.folderId);
    if (error) return error;

    const folder = getDb()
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
    const words = getWordsByFolder(folder.id, true, pagesFilter).slice(0, 60);
    const cards = getCardsByFolder(folder.id, true, pagesFilter).slice(0, 30);
    const questions = getQuestionsByFolder(folder.id, true, pagesFilter).slice(0, 15);

    const parts: string[] = [];
    if (sources.length > 0 && (!pagesFilter || pagesFilter.length === 0)) {
      parts.push(
        "ملخصات الدرس:\n" + sources.map((s) => `- ${s.source_name}: ${s.summary_text}`).join("\n")
      );
    }
    if (words.length > 0) {
      parts.push(
        "الكلمات:\n" +
          words.map((w) => `${w.word} (${w.meaning_ar})${w.example_en ? ` — ${w.example_en}` : ""}`).join("\n")
      );
    }
    if (cards.length > 0) {
      parts.push(
        "المفاهيم والنقاط الأساسية:\n" +
          cards.map((c) => `${c.front}\n${c.back}`).join("\n\n")
      );
    }
    if (questions.length > 0 && cards.length === 0 && words.length === 0) {
      parts.push(
        "أسئلة الدرس:\n" +
          questions.map((q) => `${q.prompt} -> ${q.correct_answer} (${q.explanation_ar})`).join("\n")
      );
    }

    const contextText = parts.join("\n\n").trim();
    if (!contextText) {
      return NextResponse.json(
        { error: "هذا المجلد فارغ. أضف كلمات أو بطاقات أو ملخص درس أولاً." },
        { status: 400 }
      );
    }

    const singlePositivePage =
      pagesFilter && pagesFilter.length === 1 && pagesFilter[0] > 0 ? pagesFilter[0] : null;
    const style = body.style === "teacher" ? "teacher" : "podcast";
    const defaultTitle =
      body.title?.trim() ||
      `${style === "podcast" ? "بودكاست حواري" : "شرح صوتي"}: ${folder.name}${
        singlePositivePage ? ` (ص ${singlePositivePage})` : ""
      }`;

    const generated = await generateLessonAudioOverview({
      title: folder.name,
      subjectType: folder.subject_type,
      gradeLevel: folder.grade_level,
      contextText,
      style,
    });

    const mediaId = `med-${crypto.randomUUID().slice(0, 8)}`;
    const fileName = saveMediaBuffer(mediaId, generated.ext, generated.audioBuffer);

    const saved = addLessonMedia({
      id: mediaId,
      folder_id: folder.id,
      title: defaultTitle,
      media_type: "audio",
      source_origin: "ai_podcast",
      mime_type: generated.mimeType,
      file_path: fileName,
      script_text: generated.scriptText,
      source_page: singlePositivePage,
      file_size: generated.audioBuffer.length,
    });

    return NextResponse.json({ media: saved }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر توليد الشرح الصوتي بالذكاء الاصطناعي" },
      { status: 500 }
    );
  }
}
