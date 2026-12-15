import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAuthenticatedParent, requireParentOwnsFolder } from "@/lib/auth";
import {
  addLessonMedia,
  getCardsByFolder,
  getAiUsageToday,
  getDb,
  getQuestionsByFolder,
  getSourcesByFolder,
  getWordsByFolder,
} from "@/lib/db";
import {
    MAX_VIDEO_SLIDES,
  generateSlideNarration,
  generateVideoScript,
  type VideoScriptDraft,
} from "@/lib/gemini";
import { findActiveJobForFolder, getAudioJob, startAudioJob } from "@/lib/audio-jobs";
import { deleteMediaFile, finalizeTempFile } from "@/lib/media-storage";
import { getAiDailyLimit, mediaQuotaError, reserveAiCall } from "@/lib/quotas";
import { buildLessonVideo, cleanupWorkDir, synthesizeMockClip } from "@/lib/video-overview";
import type { Folder, VocabWord } from "@/lib/types";

export const runtime = "nodejs";

const VIDEO_JOB_TIMEOUT_MS = 14 * 60 * 1000;
/** Narration clips generated in parallel (kept low to respect Gemini rate limits). */
const TTS_CONCURRENCY = 2;

/**
 * Runs one TTS call per slide with limited concurrency. The first error (quota or otherwise)
 * stops the pool: no new calls start and the error is rethrown.
 */
async function generateClips(
  narrations: string[],
  mock: boolean,
  signal: AbortSignal,
  onProgress: (done: number) => void
): Promise<Buffer[]> {
  const clips: Buffer[] = new Array(narrations.length);
  let next = 0;
  let done = 0;
  let failure: unknown = null;
  const worker = async () => {
    while (!failure && !signal.aborted) {
      const i = next++;
      if (i >= narrations.length) return;
      try {
        clips[i] = mock ? synthesizeMockClip(narrations[i], i) : await generateSlideNarration(narrations[i]);
        onProgress(++done);
      } catch (err) {
        if (!failure) failure = err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(TTS_CONCURRENCY, narrations.length) }, worker));
  if (failure) throw failure;
  if (signal.aborted) throw new Error("تم إيقاف التوليد");
  return clips;
}

/** Test-only: canned script + synthetic audio, never active when Gemini keys are configured. */
function isMockMode() {
  return (
    process.env.RAFEEQ_VIDEO_MOCK === "1" && !process.env.GEMINI_API_KEYS && !process.env.GEMINI_API_KEY
  );
}

function mockScript(folderName: string, words: VocabWord[]): VideoScriptDraft {
  const ws = words.slice(0, 12).map((w) => ({ en: w.word, ar: w.meaning_ar }));
  const slides: VideoScriptDraft["slides"] = [
    {
      title: "هيا نبدأ درس اليوم",
      bullets: [],
      words: ws.slice(0, 3),
      example_en: "",
      example_ar: "",
      narration: `أهلاً يا بطل! اليوم سنتعلم معاً درس ${folderName}. ركز معي وكرر الكلمات بصوت عالٍ.`,
    },
  ];
  for (let i = 0; i < ws.length; i += 2) {
    const pair = ws.slice(i, i + 2);
    const ex = words[i]?.example_en || "";
    slides.push({
      title: i === 0 ? "كلمات جديدة" : "نكمل الكلمات",
      bullets: pair.map((w) => `كلمة ${w.en} معناها ${w.ar}`),
      words: pair,
      example_en: ex,
      example_ar: ex ? "جملة مثال من الدرس" : "",
      narration: pair.map((w) => `كلمة ${w.en} معناها ${w.ar}. قلها معي: ${w.en}.`).join(" "),
    });
  }
  slides.push({
    title: "ملخص الدرس",
    bullets: ["راجعنا كلمات الدرس الجديدة", "كرر كل كلمة ثلاث مرات", "أنت رائع، استمر!"],
    words: [],
    example_en: "Well done!",
    example_ar: "أحسنت!",
    narration: "رائع! راجعنا كل كلمات الدرس. كرر كل كلمة ثلاث مرات وستحفظها بسرعة. أحسنت!",
  });
  return { title: folderName, slides: slides.slice(0, 10) };
}

export async function GET(request: Request) {
  const parent = await getAuthenticatedParent();
  if (!parent || parent.role === "teacher") {
    return NextResponse.json({ error: "يجب تسجيل دخول ولي الأمر أولاً" }, { status: 401 });
  }
  const jobId = (new URL(request.url).searchParams.get("jobId") || "").trim();
  const job = jobId ? getAudioJob(jobId) : null;
  if (!job || job.parentId !== parent.id || job.kind !== "video") {
    return NextResponse.json(
      { status: "missing", error: "انقطعت عملية التوليد (ربما أُعيد تشغيل السيرفر). حاول مرة أخرى." },
      { status: 404 }
    );
  }
  return NextResponse.json({
    jobId: job.id,
    status: job.status,
    stage: job.stage || null,
    mediaId: job.mediaId || null,
    error: job.error || null,
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { folderId?: string; pages?: number[] };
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
    const words = getWordsByFolder(folder.id, true, pagesFilter).slice(0, 40);
    const cards = getCardsByFolder(folder.id, true, pagesFilter).slice(0, 25);
    const questions = getQuestionsByFolder(folder.id, true, pagesFilter).slice(0, 12);

    const parts: string[] = [];
    if (sources.length > 0 && (!pagesFilter || pagesFilter.length === 0)) {
      parts.push("ملخصات الدرس:\n" + sources.map((s) => `- ${s.source_name}: ${s.summary_text}`).join("\n"));
    }
    if (words.length > 0) {
      parts.push(
        "الكلمات:\n" +
          words.map((w) => `${w.word} (${w.meaning_ar})${w.example_en ? ` — ${w.example_en}` : ""}`).join("\n")
      );
    }
    if (cards.length > 0) {
      parts.push("المفاهيم والنقاط الأساسية:\n" + cards.map((c) => `${c.front}\n${c.back}`).join("\n\n"));
    }
    if (questions.length > 0) {
      parts.push(
        "أسئلة الدرس:\n" +
          questions.map((q) => `${q.prompt} -> ${q.correct_answer}${q.explanation_ar ? ` (${q.explanation_ar})` : ""}`).join("\n")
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
    const title = `فيديو شرح: ${folder.name}${singlePositivePage ? ` (ص ${singlePositivePage})` : ""}`;

    const existing = findActiveJobForFolder(folder.id, "video");
    if (existing) {
      return NextResponse.json(
        {
          jobId: existing.id,
          status: existing.status,
          stage: existing.stage || null,
          message: "جاري تجهيز فيديو لهذا المجلد بالفعل، انتظر حتى ينتهي.",
        },
        { status: 202 }
      );
    }

    // AI calls: 1 for the script + 1 per slide narration (at most MAX_VIDEO_SLIDES). Make sure the
    // worst case fits today's cap before spending anything. The owner is exempt.
    const worstCase = 1 + MAX_VIDEO_SLIDES;
    if (parent.role !== "owner" && getAiUsageToday(parent.id) + worstCase > getAiDailyLimit()) {
      return NextResponse.json(
        {
          error: `فيديو الشرح يحتاج حتى ${worstCase} طلباً من رصيد الذكاء الاصطناعي اليومي (طلب للنص وطلب لصوت كل شريحة)، والمتبقي لا يكفي. حاول غداً.`,
        },
        { status: 429 }
      );
    }
    // Reserve the script call now; the narration calls are reserved once the slide count is known.
    const quotaErr = reserveAiCall(parent);
    if (quotaErr) {
      return NextResponse.json({ error: quotaErr }, { status: 429 });
    }

    const mock = isMockMode();
    const job = startAudioJob({
      parentId: parent.id,
      parentRole: parent.role,
      folderId: folder.id,
      kind: "video",
      timeoutMs: VIDEO_JOB_TIMEOUT_MS,
      maxRunningOfKind: 1,
      run: async ({ setStage, signal }) => {
        setStage("script");
        const script = mock
          ? mockScript(folder.name, words)
          : await generateVideoScript({
              title: folder.name,
              subjectType: folder.subject_type,
              gradeLevel: folder.grade_level,
              contextText,
            });
        if (signal.aborted) throw new Error("تم إيقاف التوليد");

        // One TTS call per slide: reserve them all up front (count now known), stop on first quota error
        setStage("audio");
        const slideCount = script.slides.length;
        if (parent.role !== "owner" && getAiUsageToday(parent.id) + slideCount > getAiDailyLimit()) {
          throw new Error("لا يكفي رصيد الذكاء الاصطناعي اليومي لتسجيل صوت كل الشرائح. حاول غداً.");
        }
        for (let i = 0; i < slideCount; i++) {
          const ttsQuotaErr = reserveAiCall(parent);
          if (ttsQuotaErr) throw new Error(ttsQuotaErr);
        }
        const clipWavs = await generateClips(
          script.slides.map((s) => s.narration),
          mock,
          signal,
          (n) => setStage(`audio:${n}/${slideCount}`)
        );
        if (signal.aborted) throw new Error("تم إيقاف التوليد");

        const mediaId = `med-${crypto.randomUUID()}`;
        const built = await buildLessonVideo({
          mediaId,
          lessonTitle: folder.name,
          slides: script.slides,
          clipWavs,
          signal,
          onStage: setStage,
        });

        const fileName = `${mediaId}.mp4`;
        try {
          setStage("saving");
          const quotaErrAfter = mediaQuotaError(parent, built.bytes);
          if (quotaErrAfter) throw new Error(quotaErrAfter);
          if (signal.aborted) throw new Error("تم إيقاف التوليد");
          finalizeTempFile(built.tempPath, fileName);
        } finally {
          cleanupWorkDir(built.workDir);
        }

        try {
          const saved = addLessonMedia({
            id: mediaId,
            folder_id: folder.id,
            title,
            media_type: "video",
            source_origin: "ai_video",
            mime_type: "video/mp4",
            file_path: fileName,
            script_text: script.slides.map((s) => `${s.title}\n${s.narration}`).join("\n\n"),
            source_page: singlePositivePage,
            file_size: built.bytes,
          });
          console.log(
            `video timeline (clip/slide sec): ${built.clipDurations
              .map((c, i) => `${c.toFixed(2)}/${built.slideDurations[i].toFixed(1)}`)
              .join(" ")}`
          );
          console.log(
            `video job saved ${saved.id}: ${(built.bytes / 1048576).toFixed(2)}MB, ${built.durationSec.toFixed(1)}s, ${script.slides.length} slides${mock ? " (mock)" : ""}`
          );
          return saved.id;
        } catch {
          deleteMediaFile(fileName);
          throw new Error("تم حذف المجلد أثناء التوليد، لم يتم حفظ الفيديو.");
        }
      },
    });

    return NextResponse.json({ jobId: job.id, status: job.status, stage: job.stage || null }, { status: 202 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر توليد فيديو الشرح" },
      { status: 500 }
    );
  }
}
