import fs from "node:fs";
import path from "node:path";
import { Type } from "@google/genai";
import { getChildById, getParentById } from "./db";
import { GeminiQuotaError, generateContentWithRetry, getExtractModel } from "./gemini";
import { extractChunkMp3, probeDurationSec, transcodeToCompactM4a } from "./lecture-audio";
import {
  LECTURE_CHUNK_SEC,
  formatClock,
  getDoneChunkIndexes,
  getLecture,
  getLectureSegments,
  listUnfinishedLectureIds,
  saveChunk,
  transcriptToText,
  updateLecture,
  updateLectureMediaFile,
  upsertTranscriptSource,
  type LectureRow,
  type LectureSegment,
} from "./lectures";
import { deleteMediaFile, getMediaDir, resolveMediaFilePath } from "./media-storage";
import { reserveAiCall } from "./quotas";
import { getDb } from "./db";

/**
 * Lecture processing queue (one lecture at a time, in-process). All progress lives in the DB
 * (status, chunks_done, one row per transcribed chunk), so a failed, paused or interrupted job
 * resumes from the next untranscribed chunk.
 */
interface QueueState {
  running: string | null;
  queue: string[];
  stage: Map<string, string>;
  controllers: Map<string, AbortController>;
  timers: Map<string, ReturnType<typeof setTimeout>>;
  orphansResumed: boolean;
}

declare global {
  var __rafeeqLectureQueue: QueueState | undefined;
  var __rafeeqMockChunkCalls: number | undefined;
}

function state(): QueueState {
  if (!globalThis.__rafeeqLectureQueue) {
    globalThis.__rafeeqLectureQueue = {
      running: null,
      queue: [],
      stage: new Map(),
      controllers: new Map(),
      timers: new Map(),
      orphansResumed: false,
    };
  }
  return globalThis.__rafeeqLectureQueue;
}

class PauseError extends Error {
  retryAt: number;
  constructor(message: string, retryAt = 0) {
    super(message);
    this.retryAt = retryAt;
  }
}

class DeletedError extends Error {}

function mockMode(): "" | "ok" | "quota" {
  const v = (process.env.RAFEEQ_AI_MOCK || "").trim().toLowerCase();
  if (v === "quota") return "quota";
  if (v === "1" || v === "true") return "ok";
  return "";
}

export function isLectureActive(id: string): boolean {
  const s = state();
  return s.running === id || s.queue.includes(id);
}

export function getLectureStage(id: string): { active: boolean; queued: boolean; stage: string } {
  const s = state();
  return { active: s.running === id, queued: s.queue.includes(id), stage: s.stage.get(id) || "" };
}

/** Queue a lecture (no-op when already queued or running). */
export function enqueueLecture(id: string) {
  const s = state();
  const t = s.timers.get(id);
  if (t) {
    clearTimeout(t);
    s.timers.delete(id);
  }
  if (isLectureActive(id)) return;
  s.queue.push(id);
  void pump();
}

export function cancelLecture(id: string) {
  const s = state();
  s.queue = s.queue.filter((q) => q !== id);
  s.controllers.get(id)?.abort();
  const t = s.timers.get(id);
  if (t) clearTimeout(t);
  s.timers.delete(id);
}

/** After a restart, lectures left in processing/transcribing are re-queued once per process. */
export function resumeOrphanedLectures() {
  const s = state();
  if (s.orphansResumed) return;
  s.orphansResumed = true;
  for (const id of listUnfinishedLectureIds()) enqueueLecture(id);
}

async function pump() {
  const s = state();
  if (s.running) return;
  const id = s.queue.shift();
  if (!id) return;
  s.running = id;
  const controller = new AbortController();
  s.controllers.set(id, controller);
  try {
    await processLecture(id, controller.signal);
  } catch (err) {
    handleFailure(id, err);
  } finally {
    s.controllers.delete(id);
    s.stage.delete(id);
    s.running = null;
    setTimeout(() => void pump(), 0);
  }
}

function handleFailure(id: string, err: unknown) {
  if (err instanceof DeletedError || !getLecture(id)) return;
  if (err instanceof GeminiQuotaError || err instanceof PauseError) {
    const retryAt = err.retryAt || 0;
    updateLecture(id, { status: "paused", error: err.message, retry_at: retryAt });
    // Auto-resume shortly after the quota resets (also resumable by hand).
    if (retryAt > Date.now() && retryAt - Date.now() < 26 * 3600 * 1000) {
      const s = state();
      const timer = setTimeout(() => {
        s.timers.delete(id);
        const lec = getLecture(id);
        if (lec && lec.status === "paused") enqueueLecture(id);
      }, retryAt - Date.now() + 60_000);
      timer.unref?.();
      s.timers.set(id, timer);
    }
    return;
  }
  const msg = err instanceof Error ? err.message : "حدث خطأ أثناء معالجة المحاضرة";
  console.error("lecture job failed:", id, msg);
  updateLecture(id, { status: "error", error: msg.slice(0, 500), retry_at: 0 });
}

function parentForLecture(lec: LectureRow) {
  const child = getChildById(lec.child_id);
  const parentId = child?.parent_id || "parent-owner";
  return getParentById(parentId);
}

function folderContext(lec: LectureRow): string {
  const row = getDb()
    .prepare(
      `SELECT f.name AS name, pf.name AS parent_name FROM folders f LEFT JOIN folders pf ON f.parent_id = pf.id WHERE f.id = ?`
    )
    .get(lec.folder_id) as { name: string; parent_name: string | null } | undefined;
  return [row?.parent_name, row?.name].filter(Boolean).join(" / ");
}

async function processLecture(id: string, signal: AbortSignal) {
  const s = state();
  let lec = getLecture(id);
  if (!lec) return;
  updateLecture(id, { error: "", retry_at: 0 });

  const media = getDb().prepare("SELECT * FROM lesson_media WHERE id = ?").get(lec.media_id) as
    | { id: string; file_path: string }
    | undefined;
  if (!media) throw new DeletedError();

  // Stage 1: transcode the original upload to compact mono m4a (once).
  if (lec.orig_file) {
    updateLecture(id, { status: "processing" });
    s.stage.set(id, "تجهيز الملف الصوتي وضغطه");
    const origPath = resolveMediaFilePath(lec.orig_file);
    if (!origPath) throw new Error("الملف الأصلي غير موجود على السيرفر. احذف المحاضرة وارفعها مرة أخرى.");
    const safeId = lec.media_id.replace(/[^a-zA-Z0-9_-]/g, "");
    const finalName = `${safeId}.m4a`;
    const tmpPath = path.join(getMediaDir(), `${finalName}.part`);
    try {
      await transcodeToCompactM4a(origPath, tmpPath, signal);
      if (!getLecture(id)) throw new DeletedError();
      fs.renameSync(tmpPath, path.join(getMediaDir(), finalName));
    } catch (err) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
      throw err;
    }
    const finalPath = path.join(getMediaDir(), finalName);
    const size = fs.statSync(finalPath).size;
    const duration = await probeDurationSec(finalPath);
    updateLectureMediaFile(lec.media_id, finalName, "audio/mp4", size);
    if (lec.orig_file !== finalName) deleteMediaFile(lec.orig_file);
    updateLecture(id, { orig_file: "", duration_sec: duration });
    lec = getLecture(id);
    if (!lec) throw new DeletedError();
  }

  const mediaRow = getDb().prepare("SELECT file_path FROM lesson_media WHERE id = ?").get(lec.media_id) as
    | { file_path: string }
    | undefined;
  const audioPath = mediaRow ? resolveMediaFilePath(mediaRow.file_path) : null;
  if (!audioPath) throw new Error("ملف المحاضرة غير موجود على السيرفر");

  let duration = lec.duration_sec;
  if (!duration) {
    duration = await probeDurationSec(audioPath);
    updateLecture(id, { duration_sec: duration });
  }
  if (!duration) throw new Error("تعذر قراءة مدة الملف الصوتي");

  // Stage 2: transcribe chunk by chunk (skipping chunks already saved).
  const total = Math.max(1, Math.ceil(Math.max(1, duration - 2) / LECTURE_CHUNK_SEC));
  const done = getDoneChunkIndexes(id);
  updateLecture(id, { status: "transcribing", chunks_total: total, chunks_done: done.size });
  const parent = parentForLecture(lec);
  const context = folderContext(lec);

  for (let idx = 0; idx < total; idx++) {
    if (done.has(idx)) continue;
    if (signal.aborted || !getLecture(id)) throw new DeletedError();
    s.stage.set(id, `تفريغ الجزء ${idx + 1} من ${total}`);
    if (parent) {
      const limitErr = reserveAiCall(parent);
      if (limitErr) throw new PauseError(limitErr, 0);
    }
    const start = idx * LECTURE_CHUNK_SEC;
    const len = Math.min(LECTURE_CHUNK_SEC, duration - start);
    const audio = await extractChunkMp3(audioPath, start, Math.max(1, len), signal);
    const segments = await transcribeChunk(audio, start, len, lec.title, context);
    if (!getLecture(id)) throw new DeletedError();
    saveChunk(id, idx, start, segments);
    done.add(idx);
    updateLecture(id, { chunks_done: done.size });
  }

  // Stage 3: save the transcript as a folder source.
  s.stage.set(id, "حفظ التفريغ في المادة");
  const fresh = getLecture(id);
  if (!fresh) throw new DeletedError();
  const text = transcriptToText(getLectureSegments(id));
  const sourceId = upsertTranscriptSource(fresh, text || "(لم يتم التعرف على كلام في التسجيل)");
  updateLecture(id, { status: "done", source_id: sourceId, error: "", retry_at: 0 });
}

const SEGMENTS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    segments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          start_sec: { type: Type.NUMBER, description: "Paragraph start time in seconds from the start of THIS audio clip" },
          text: { type: Type.STRING },
        },
        required: ["start_sec", "text"],
      },
    },
  },
  required: ["segments"],
};

export interface TranscribeOptions {
  /** Prompt flavour. "video" is for general web videos (YouTube), "lecture" for recorded lectures. */
  kind?: "lecture" | "video";
  /** Send a public YouTube URL to Gemini instead of inline audio (used when the server cannot download it). */
  youtubeUrl?: string;
}

export async function transcribeChunk(
  audio: Buffer | null,
  offsetSec: number,
  lengthSec: number,
  title: string,
  context: string,
  options: TranscribeOptions = {}
): Promise<LectureSegment[]> {
  const mock = mockMode();
  // Test hook: RAFEEQ_AI_MOCK=quota:N lets N chunk calls succeed, then simulates exhausted keys.
  const after = /^quota:(\d+)$/.exec((process.env.RAFEEQ_AI_MOCK || "").trim());
  if (after) {
    globalThis.__rafeeqMockChunkCalls = (globalThis.__rafeeqMockChunkCalls || 0) + 1;
    if (globalThis.__rafeeqMockChunkCalls > Number(after[1])) {
      throw new GeminiQuotaError("تم استنفاد حصة الذكاء الاصطناعي (تجربة)", Date.now() + 5 * 3600 * 1000);
    }
    return mockSegments(offsetSec, lengthSec);
  }
  if (mock === "quota") throw new GeminiQuotaError("mock quota", Date.now() + 5 * 3600 * 1000);
  if (mock === "ok") return mockSegments(offsetSec, lengthSec);

  const intro =
    options.kind === "video"
      ? `You are a professional transcriber for educational videos.
The attached ${options.youtubeUrl ? "video (a public YouTube video; transcribe only the requested time range)" : "audio"} is part of a video${context ? ` used for studying "${context}"` : ""}${title ? ` titled "${title}"` : ""}.
It starts at ${formatClock(offsetSec)} of the full video and lasts about ${Math.max(1, Math.round(lengthSec / 60))} minutes.
The speaker may use Arabic (possibly Egyptian colloquial), English, or a mix with technical terms.
`
      : `You are a professional transcriber for university lectures (clinical pharmacy / medicine).
The attached audio is part of a recorded lecture${context ? ` for the course "${context}"` : ""}${title ? ` titled "${title}"` : ""}.
It starts at ${formatClock(offsetSec)} of the full recording and lasts about ${Math.round(lengthSec / 60)} minutes.
The lecturer speaks Egyptian Arabic mixed with English medical/scientific terms.
`;
  const prompt = `${intro}
Transcribe ALL speech verbatim and accurately:
- Write Arabic speech in Arabic script as spoken (Egyptian colloquial is fine).
${
    options.kind === "video"
      ? "- Keep English words and technical terms in English (Latin letters), spelled correctly. Never translate or transliterate them into Arabic letters."
      : '- Keep every English word, drug name, disease, abbreviation and medical term in English (Latin letters), spelled correctly (e.g. "Pharmacokinetics", "ACE inhibitors", "bioavailability"). Never translate or transliterate them into Arabic letters.'
  }
- Split into paragraphs of roughly 20–60 seconds at natural pauses or topic changes.
- start_sec = when that paragraph starts, in seconds from the beginning of THIS ${options.youtubeUrl ? "requested range" : "clip"} (0 to ${Math.round(lengthSec)}).
- Do not summarize, skip, or add commentary. Omit long silences and filler noise. If there is no speech, return an empty list.`;

  const { text } = await generateContentWithRetry(
    getExtractModel(),
    {
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            options.youtubeUrl
              ? {
                  fileData: { fileUri: options.youtubeUrl, mimeType: "video/*" },
                  videoMetadata: {
                    startOffset: `${Math.floor(offsetSec)}s`,
                    endOffset: `${Math.ceil(offsetSec + lengthSec)}s`,
                  },
                }
              : { inlineData: { mimeType: "audio/mp3", data: (audio || Buffer.alloc(0)).toString("base64") } },
          ],
        },
      ],
      config: {
        ...(options.youtubeUrl ? { mediaResolution: "MEDIA_RESOLUTION_LOW" } : {}),
        responseMimeType: "application/json",
        responseSchema: SEGMENTS_SCHEMA,
        maxOutputTokens: 32768,
        temperature: 0.1,
      },
    },
    options.youtubeUrl ? 420_000 : 240_000
  );
  if (!text) throw new Error("لم يرجع الذكاء الاصطناعي نصاً للتفريغ");
  let parsed: { segments?: Array<{ start_sec?: number; text?: string }> };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("رد التفريغ غير مكتمل، اضغط استكمال للمحاولة مرة أخرى");
  }
  const out: LectureSegment[] = [];
  const rawSegs = parsed.segments || [];
  // Gemini sometimes reports absolute video times for a sub-range: shift them back to range-relative.
  const absolute =
    Boolean(options.youtubeUrl) &&
    offsetSec > 0 &&
    rawSegs.length > 0 &&
    rawSegs.every((sg) => (Number(sg.start_sec) || 0) >= offsetSec - 5);
  for (const seg of rawSegs) {
    const t = String(seg.text || "").trim();
    if (!t) continue;
    const startRaw = (Number(seg.start_sec) || 0) - (absolute ? offsetSec : 0);
    const rel = Math.min(Math.max(0, startRaw), Math.max(0, lengthSec));
    out.push({ start: Math.round((offsetSec + rel) * 10) / 10, text: t.slice(0, 8000) });
  }
  out.sort((a, b) => a.start - b.start);
  return out;
}

function mockSegments(offsetSec: number, lengthSec: number): LectureSegment[] {
  const lines = [
    "النهارده هنتكلم عن الـ Pharmacokinetics وإزاي الدوا بيتحرك جوه الجسم.",
    "أول حاجة الـ absorption، يعني الامتصاص، وبيتأثر بالـ bioavailability والـ first-pass metabolism.",
    "بعد كده الـ distribution، وهنا مهم نفهم الـ volume of distribution والـ plasma protein binding.",
    "وبعدين الـ metabolism في الكبد عن طريق الـ cytochrome P450 enzymes زي CYP3A4.",
    "وأخيراً الـ excretion عن طريق الكلى، وبنحسب الـ clearance والـ half-life.",
  ];
  const step = Math.max(5, Math.floor(lengthSec / lines.length));
  return lines
    .map((text, i) => ({ start: offsetSec + i * step, text }))
    .filter((s) => s.start < offsetSec + Math.max(lengthSec, 1));
}

export interface LectureStudyMaterial {
  cards: Array<{ front: string; back: string; hint: string }>;
  questions: Array<{
    question_type: "mcq" | "true_false" | "fill_blank";
    prompt: string;
    options: string[];
    correct_answer: string;
    explanation_ar: string;
    difficulty: number;
  }>;
}

/** Study cards + quiz questions from a lecture transcript (university level, terms kept in English). */
export async function generateLectureStudyMaterial(params: {
  transcript: string;
  title: string;
  context: string;
  gradeLevel: string;
}): Promise<LectureStudyMaterial> {
  const mock = mockMode();
  if (mock === "quota") throw new GeminiQuotaError("mock quota", Date.now() + 5 * 3600 * 1000);
  if (mock === "ok") {
    return {
      cards: [
        { front: "What is bioavailability?", back: "النسبة من الجرعة اللي بتوصل للـ systemic circulation بدون تغيير.", hint: "IV = 100%" },
        { front: "CYP3A4", back: "أهم enzyme في الـ hepatic metabolism لأغلب الأدوية.", hint: "Cytochrome P450" },
      ],
      questions: [
        {
          question_type: "mcq",
          prompt: "Which route has 100% bioavailability?",
          options: ["Oral", "IV", "Rectal", "Transdermal"],
          correct_answer: "IV",
          explanation_ar: "الحقن الوريدي بيدخل الدم مباشرة.",
          difficulty: 1,
        },
        {
          question_type: "true_false",
          prompt: "First-pass metabolism happens mainly in the liver.",
          options: ["صح", "خطأ"],
          correct_answer: "صح",
          explanation_ar: "الكبد هو المكان الأساسي للـ first-pass effect.",
          difficulty: 1,
        },
      ],
    };
  }

  const prompt = `أنت أستاذ جامعي خبير. النص التالي تفريغ محاضرة صوتية${params.context ? ` لمادة "${params.context}"` : ""}${
    params.title ? ` بعنوان "${params.title}"` : ""
  }${params.gradeLevel ? ` (${params.gradeLevel})` : ""}. المحاضرة بالعامية المصرية مع مصطلحات إنجليزية.
المطلوب لطالب جامعي يذاكر:
1) study_cards: من 10 إلى 20 بطاقة مذاكرة تغطي أهم المفاهيم والتعريفات والأدوية والآليات والأرقام المذكورة. front سؤال/مصطلح قصير، back إجابة دقيقة ومختصرة، hint تلميح للتذكر.
2) questions: 10 أسئلة متنوعة (mcq بأربع اختيارات، true_false باختياري ["صح","خطأ"]، fill_blank بدون اختيارات) مع الإجابة الصحيحة وشرح قصير بالعربي و difficulty من 1 إلى 3.
مهم: اكتب المصطلحات العلمية وأسماء الأدوية بالإنجليزي كما هي، والشرح بالعربي المبسط. اعتمد فقط على ما قيل في المحاضرة.`;

  const { text } = await generateContentWithRetry(
    getExtractModel(),
    {
      contents: [{ role: "user", parts: [{ text: prompt }, { text: `\n\n--- التفريغ ---\n${params.transcript}` }] }],
      config: {
        maxOutputTokens: 16384,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            study_cards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: { front: { type: Type.STRING }, back: { type: Type.STRING }, hint: { type: Type.STRING } },
                required: ["front", "back", "hint"],
              },
            },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question_type: { type: Type.STRING, enum: ["mcq", "true_false", "fill_blank"] },
                  prompt: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correct_answer: { type: Type.STRING },
                  explanation_ar: { type: Type.STRING },
                  difficulty: { type: Type.INTEGER },
                },
                required: ["question_type", "prompt", "options", "correct_answer", "explanation_ar", "difficulty"],
              },
            },
          },
          required: ["study_cards", "questions"],
        },
      },
    },
    150_000
  );
  if (!text) throw new Error("لم يرجع الذكاء الاصطناعي نتيجة");
  const parsed = JSON.parse(text) as {
    study_cards?: Array<{ front?: string; back?: string; hint?: string }>;
    questions?: Array<Partial<LectureStudyMaterial["questions"][number]>>;
  };
  const types = ["mcq", "true_false", "fill_blank"] as const;
  return {
    cards: (parsed.study_cards || [])
      .filter((c) => c.front?.trim() && c.back?.trim())
      .slice(0, 25)
      .map((c) => ({ front: c.front!.trim(), back: c.back!.trim(), hint: (c.hint || "").trim() })),
    questions: (parsed.questions || [])
      .filter((q) => q.prompt?.trim() && q.correct_answer?.trim() && types.includes(q.question_type as never))
      .slice(0, 15)
      .map((q) => ({
        question_type: q.question_type as LectureStudyMaterial["questions"][number]["question_type"],
        prompt: q.prompt!.trim(),
        options: (q.options || []).map((o) => String(o).trim()).filter(Boolean).slice(0, 6),
        correct_answer: q.correct_answer!.trim(),
        explanation_ar: (q.explanation_ar || "").trim(),
        difficulty: Math.min(3, Math.max(1, Number(q.difficulty) || 1)),
      })),
  };
}

export function lectureFolderContext(lec: LectureRow): string {
  return folderContext(lec);
}
