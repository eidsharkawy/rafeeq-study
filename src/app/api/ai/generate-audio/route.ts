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
import { findActiveJobForFolder, getAudioJob, startAudioJob } from "@/lib/audio-jobs";
import { getAuthenticatedParent } from "@/lib/auth";
import { deleteMediaFile, saveMediaBuffer, transcodeWavToMp3 } from "@/lib/media-storage";
import { mediaQuotaError, reserveAiCall } from "@/lib/quotas";
import type { Folder } from "@/lib/types";

export async function GET(request: Request) {
  const parent = await getAuthenticatedParent();
  if (!parent || parent.role === "teacher") {
    return NextResponse.json({ error: "يجب تسجيل دخول ولي الأمر أولاً" }, { status: 401 });
  }
  const jobId = (new URL(request.url).searchParams.get("jobId") || "").trim();
  const job = jobId ? getAudioJob(jobId) : null;
  if (!job || job.parentId !== parent.id) {
    return NextResponse.json(
      { status: "missing", error: "انقطعت عملية التوليد (ربما أُعيد تشغيل السيرفر). حاول مرة أخرى." },
      { status: 404 }
    );
  }
  return NextResponse.json({
    jobId: job.id,
    status: job.status,
    mediaId: job.mediaId || null,
    error: job.error || null,
  });
}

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
    const { parent, error } = await requireParentOwnsFolder(body.folderId);
    if (error || !parent) return error!;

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

    const existing = findActiveJobForFolder(folder.id);
    if (existing) {
      return NextResponse.json(
        {
          jobId: existing.id,
          status: existing.status,
          message: "جاري توليد شرح صوتي لهذا المجلد بالفعل، انتظر حتى ينتهي.",
        },
        { status: 202 }
      );
    }

    const quotaErr = reserveAiCall(parent);
    if (quotaErr) {
      return NextResponse.json({ error: quotaErr }, { status: 429 });
    }

    const job = startAudioJob({
      parentId: parent.id,
      parentRole: parent.role,
      folderId: folder.id,
      run: async () => {
        const generated = await generateLessonAudioOverview({
          title: folder.name,
          subjectType: folder.subject_type,
          gradeLevel: folder.grade_level,
          contextText,
          style,
        });

        // Compress WAV -> 128k mastered MP3; keep direct MP3 when already synthesized as MP3
        const mp3 =
          generated.ext === "mp3"
            ? generated.audioBuffer
            : await transcodeWavToMp3(generated.audioBuffer);
        const audioBuffer = mp3 || generated.audioBuffer;
        const ext = mp3 ? "mp3" : generated.ext;
        const mimeType = mp3 ? "audio/mpeg" : generated.mimeType;

        const quotaErrAfter = mediaQuotaError(parent, audioBuffer.length);
        if (quotaErrAfter) throw new Error(quotaErrAfter);

        const mediaId = `med-${crypto.randomUUID()}`;
        const fileName = saveMediaBuffer(mediaId, ext, audioBuffer);

        let saved: ReturnType<typeof addLessonMedia>;
        try {
          saved = addLessonMedia({
          id: mediaId,
          folder_id: folder.id,
          title: defaultTitle,
          media_type: "audio",
          source_origin: "ai_podcast",
          mime_type: mimeType,
          file_path: fileName,
          script_text: generated.scriptText,
          source_page: singlePositivePage,
          file_size: audioBuffer.length,
          });
        } catch {
          // Folder was deleted while generating: don't leave an orphan file behind
          deleteMediaFile(fileName);
          throw new Error("تم حذف المجلد أثناء التوليد، لم يتم حفظ الشرح.");
        }
        return saved.id;
      },
    });

    return NextResponse.json({ jobId: job.id, status: job.status }, { status: 202 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر توليد الشرح الصوتي بالذكاء الاصطناعي" },
      { status: 500 }
    );
  }
}
