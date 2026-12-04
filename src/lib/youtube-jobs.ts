import crypto from "node:crypto";
import { getChildById, getDb, getParentById } from "./db";
import { GeminiQuotaError } from "./gemini";
import { extractChunkMp3, probeDurationSec } from "./lecture-audio";
import { transcribeChunk } from "./lecture-jobs";
import { LECTURE_CHUNK_SEC, formatClock, transcriptToText, type LectureSegment } from "./lectures";
import { reserveAiCall } from "./quotas";
import { allowRequest } from "./rate-limit";
import {
  MAX_VIDEO_SEC,
  YtError,
  downloadAudio,
  fetchCaptions,
  fetchOEmbedTitle,
  fetchVideoInfo,
  makeWorkDir,
  parseYouTubeUrl,
  removeWorkDir,
  type VideoInfo,
} from "./youtube";

/**
 * YouTube link imports. One row per request in youtube_imports; a single in-process worker
 * extracts the text and saves it as a text source (with the video link) in the folder.
 *
 * Text extraction order:
 *   1. captions via yt-dlp (Arabic, then English; manual before auto-generated)  - no AI cost
 *   2. audio via yt-dlp + chunked Gemini transcription (same code as audio lectures)
 *   3. when YouTube blocks the server, Gemini reads the public video URL directly (chunked)
 */
export type YoutubeStatus = "queued" | "working" | "done" | "error";
export type YoutubeMethod = "" | "captions" | "audio" | "gemini";

export interface YoutubeImportRow {
  id: string;
  folder_id: string;
  /** 'parent' or the child id who added it. */
  added_by: string;
  parent_id: string;
  url: string;
  video_id: string;
  title: string;
  duration_sec: number;
  status: YoutubeStatus;
  stage: string;
  method: YoutubeMethod;
  error: string;
  source_id: string;
  created_at: string;
  updated_at: string;
}

let schemaReady = false;

/** Idempotent, additive-only schema. */
export function ensureYoutubeSchema() {
  if (schemaReady) return;
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS youtube_imports (
      id TEXT PRIMARY KEY,
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      added_by TEXT NOT NULL DEFAULT 'parent',
      parent_id TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL,
      video_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      duration_sec REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'queued',
      stage TEXT NOT NULL DEFAULT '',
      method TEXT NOT NULL DEFAULT '',
      error TEXT NOT NULL DEFAULT '',
      source_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_youtube_imports_folder ON youtube_imports(folder_id, created_at DESC);
  `);
  schemaReady = true;
}

function db() {
  ensureYoutubeSchema();
  return getDb();
}

const nowIso = () => new Date().toISOString();

export function getYoutubeImport(id: string): YoutubeImportRow | null {
  return (db().prepare("SELECT * FROM youtube_imports WHERE id = ?").get(id) as YoutubeImportRow | undefined) || null;
}

/** Imports still running or failed (done ones live on as sources). Newest first. */
export function listOpenYoutubeImports(folderId: string): YoutubeImportRow[] {
  return db()
    .prepare("SELECT * FROM youtube_imports WHERE folder_id = ? AND status != 'done' ORDER BY created_at DESC LIMIT 20")
    .all(folderId) as unknown as YoutubeImportRow[];
}

export function deleteYoutubeImport(id: string) {
  db().prepare("DELETE FROM youtube_imports WHERE id = ?").run(id);
}

function updateImport(
  id: string,
  patch: Partial<Pick<YoutubeImportRow, "title" | "duration_sec" | "status" | "stage" | "method" | "error" | "source_id">>
) {
  const keys = Object.keys(patch) as Array<keyof typeof patch>;
  if (keys.length === 0) return;
  const sets = keys.map((k) => `${k} = ?`).join(", ");
  db()
    .prepare(`UPDATE youtube_imports SET ${sets}, updated_at = ? WHERE id = ?`)
    .run(...keys.map((k) => patch[k] as string | number), nowIso(), id);
}

export function createYoutubeImport(input: {
  folderId: string;
  addedBy: string;
  parentId: string;
  url: string;
  videoId: string;
}): YoutubeImportRow {
  const id = `yt-${crypto.randomUUID().slice(0, 12)}`;
  const t = nowIso();
  db()
    .prepare(
      `INSERT INTO youtube_imports (id, folder_id, added_by, parent_id, url, video_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?)`
    )
    .run(id, input.folderId, input.addedBy, input.parentId, input.url, input.videoId, t, t);
  return getYoutubeImport(id)!;
}

// ----- queue -----

interface QueueState {
  running: string | null;
  queue: string[];
  controllers: Map<string, AbortController>;
  orphansHandled: boolean;
}

declare global {
  var __rafeeqYoutubeQueue: QueueState | undefined;
}

function state(): QueueState {
  if (!globalThis.__rafeeqYoutubeQueue) {
    globalThis.__rafeeqYoutubeQueue = { running: null, queue: [], controllers: new Map(), orphansHandled: false };
  }
  return globalThis.__rafeeqYoutubeQueue;
}

export const MAX_QUEUED_IMPORTS = 6;

export function queueLength(): number {
  const s = state();
  return s.queue.length + (s.running ? 1 : 0);
}

export function isImportActive(id: string): boolean {
  const s = state();
  return s.running === id || s.queue.includes(id);
}

export function enqueueYoutubeImport(id: string) {
  const s = state();
  if (isImportActive(id)) return;
  s.queue.push(id);
  void pump();
}

/** After a restart, imports left queued/working can't continue (in-memory work); mark them failed so the user can retry. */
export function failOrphanedYoutubeImports() {
  const s = state();
  if (s.orphansHandled) return;
  s.orphansHandled = true;
  db()
    .prepare(
      "UPDATE youtube_imports SET status = 'error', stage = '', error = ?, updated_at = ? WHERE status IN ('queued','working')"
    )
    .run("السيرفر اتعمله إعادة تشغيل أثناء المعالجة. دوس «حاول تاني».", nowIso());
}

async function pump() {
  const s = state();
  if (s.running) return;
  const id = s.queue.shift();
  if (!id) return;
  s.running = id;
  const controller = new AbortController();
  s.controllers.set(id, controller);
  const timeout = setTimeout(() => controller.abort(), 90 * 60_000);
  try {
    await processImport(id, controller.signal);
  } catch (err) {
    handleFailure(id, err);
  } finally {
    clearTimeout(timeout);
    s.controllers.delete(id);
    s.running = null;
    setTimeout(() => void pump(), 0);
  }
}

function handleFailure(id: string, err: unknown) {
  if (!getYoutubeImport(id)) return;
  let msg: string;
  if (err instanceof GeminiQuotaError) msg = err.message;
  else if (err instanceof YtError) msg = err.message;
  else {
    console.error("youtube import failed:", id, err instanceof Error ? err.message : err);
    msg = err instanceof Error && err.message ? err.message : "حصل خطأ أثناء معالجة الفيديو";
  }
  updateImport(id, { status: "error", stage: "", error: msg.slice(0, 500) });
}

function mockMode(): boolean {
  const v = (process.env.RAFEEQ_AI_MOCK || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "quota" || /^quota:\d+$/.test(v);
}

function folderContext(folderId: string): string {
  const row = getDb()
    .prepare(
      `SELECT f.name AS name, pf.name AS parent_name FROM folders f LEFT JOIN folders pf ON f.parent_id = pf.id WHERE f.id = ?`
    )
    .get(folderId) as { name: string; parent_name: string | null } | undefined;
  return [row?.parent_name, row?.name].filter(Boolean).join(" / ");
}

function aiOwner(row: YoutubeImportRow) {
  if (row.parent_id) {
    const p = getParentById(row.parent_id);
    if (p) return p;
  }
  const child = row.added_by !== "parent" ? getChildById(row.added_by) : null;
  return getParentById(child?.parent_id || "parent-owner");
}

/** Rate-limit how many AI-transcribed (non-caption) videos one person can start per hour. */
function aiFallbackAllowed(row: YoutubeImportRow): boolean {
  const isStudent = row.added_by !== "parent";
  return allowRequest(`yt-ai:${row.added_by}`, isStudent ? 4 : 10, 60 * 60 * 1000);
}

const LONG_MESSAGE = "الفيديو أطول من الحد المسموح (ساعتين). اختار فيديو أقصر.";

async function processImport(id: string, signal: AbortSignal) {
  const row = getYoutubeImport(id);
  if (!row) return;
  const parsed = parseYouTubeUrl(row.url);
  if (!parsed) throw new Error("رابط يوتيوب غير صالح");
  updateImport(id, { status: "working", stage: "قراءة بيانات الفيديو", error: "", method: "" });

  const dir = makeWorkDir(parsed.videoId);
  try {
    let title = row.title;
    let durationSec = row.duration_sec;
    let ytBlocked = false;
    let ytMissing = false;
    let info: VideoInfo | null = null;

    // Metadata via yt-dlp when possible; fall back to oEmbed (title only).
    try {
      info = await fetchVideoInfo(parsed.canonicalUrl, dir, signal);
      if (info.title) title = info.title;
      durationSec = info.durationSec;
    } catch (err) {
      if (err instanceof YtError) {
        if (err.kind === "unavailable") throw err;
        ytBlocked = err.kind === "blocked" || err.kind === "throttled" || err.kind === "other";
        ytMissing = err.kind === "missing-tool";
      } else throw err;
    }
    if (!title) title = (await fetchOEmbedTitle(parsed.canonicalUrl)) || `فيديو يوتيوب ${parsed.videoId}`;
    if (durationSec > MAX_VIDEO_SEC) throw new YtError("toolong", LONG_MESSAGE);
    updateImport(id, { title, duration_sec: durationSec });
    if (signal.aborted) throw new Error("اتلغت المعالجة لأنها أخدت وقت طويل");

    let segments: LectureSegment[] = [];
    let method: YoutubeMethod = "";
    let langNote = "";

    // 1) Captions
    if (!ytBlocked && !ytMissing && info) {
      updateImport(id, { stage: "استخراج الترجمة (captions)" });
      try {
        const caps = await fetchCaptions(parsed.canonicalUrl, dir, info!, signal);
        segments = caps.segments;
        method = "captions";
        langNote = `${/^ar/i.test(caps.lang) ? "عربي" : "إنجليزي"}${caps.auto ? " (ترجمة تلقائية)" : ""}`;
      } catch (err) {
        if (!(err instanceof YtError)) throw err;
        if (err.kind === "unavailable") throw err;
        if (err.kind === "blocked") ytBlocked = true;
        // "throttled" or "nocaptions": fall through to the audio route
      }
    }

    // 2) Audio download + transcription
    if (segments.length === 0 && !ytBlocked && !ytMissing) {
      if (!aiFallbackAllowed(row)) throw new Error("طلبت تفريغ فيديوهات كتير في ساعة. استنى شوية وحاول تاني.");
      updateImport(id, { stage: "تحميل الصوت من الفيديو", method: "audio" });
      try {
        const audioPath = await downloadAudio(parsed.canonicalUrl, dir, signal);
        const duration = (await probeDurationSec(audioPath)) || durationSec;
        if (!duration) throw new Error("تعذر قراءة مدة الصوت");
        if (duration > MAX_VIDEO_SEC + 30) throw new YtError("toolong", LONG_MESSAGE);
        updateImport(id, { duration_sec: duration });
        segments = await transcribeChunks({
          row,
          signal,
          title,
          duration,
          audioPath,
        });
        method = "audio";
      } catch (err) {
        if (err instanceof YtError && (err.kind === "blocked" || err.kind === "throttled")) ytBlocked = true;
        else throw err;
      }
    }

    // 3) Gemini reads the public URL itself (works when YouTube blocks this server)
    if (segments.length === 0) {
      if (!mockMode() && !ytMissing && !ytBlocked) throw new YtError("nocaptions", "تعذر استخراج نص من الفيديو");
      if (!aiFallbackAllowed(row)) throw new Error("طلبت تفريغ فيديوهات كتير في ساعة. استنى شوية وحاول تاني.");
      updateImport(id, { stage: "تفريغ الفيديو بالذكاء الاصطناعي", method: "gemini" });
      segments = await transcribeChunks({ row, signal, title, duration: durationSec, youtubeUrl: parsed.canonicalUrl });
      method = "gemini";
    }

    if (segments.length === 0) throw new YtError("nocaptions", "ماطلعش كلام مفهوم من الفيديو");

    updateImport(id, { stage: "حفظ النص في المادة" });
    const header = [
      `رابط الفيديو: ${parsed.canonicalUrl}`,
      method === "captions" ? `المصدر: ترجمة يوتيوب ${langNote}` : "المصدر: تفريغ صوتي بالذكاء الاصطناعي",
    ].join("\n");
    const text = `${header}\n\n${transcriptToText(segments)}`;
    const sourceName = `فيديو يوتيوب: ${title}`.slice(0, 250);
    const sourceId = `src-${crypto.randomUUID().slice(0, 10)}`;
    getDb()
      .prepare(
        `INSERT INTO lesson_sources (id, folder_id, source_name, source_type, summary_text, uploaded_by, source_url, created_at)
         VALUES (?, ?, ?, 'text', ?, ?, ?, ?)`
      )
      .run(sourceId, row.folder_id, sourceName, text, row.added_by || "parent", parsed.canonicalUrl, nowIso());
    updateImport(id, { status: "done", stage: "", method, source_id: sourceId, error: "" });
  } finally {
    removeWorkDir(dir);
  }
}

/**
 * Chunked Gemini transcription (10-minute chunks, same helper as audio lectures). With audioPath it sends
 * mp3 chunks; with youtubeUrl it asks Gemini to read that range of the public video.
 */
async function transcribeChunks(params: {
  row: YoutubeImportRow;
  signal: AbortSignal;
  title: string;
  duration: number;
  audioPath?: string;
  youtubeUrl?: string;
}): Promise<LectureSegment[]> {
  const { row, signal, title } = params;
  const parent = aiOwner(row);
  const context = folderContext(row.folder_id);
  const known = params.duration > 0;
  const total = known ? Math.max(1, Math.ceil(Math.max(1, params.duration - 2) / LECTURE_CHUNK_SEC)) : Math.ceil(MAX_VIDEO_SEC / LECTURE_CHUNK_SEC);
  const all: LectureSegment[] = [];
  let emptyInARow = 0;
  for (let idx = 0; idx < total; idx++) {
    if (signal.aborted) throw new Error("اتلغت المعالجة لأنها أخدت وقت طويل");
    updateImport(row.id, { stage: `تفريغ الجزء ${idx + 1}${known ? ` من ${total}` : ""}` });
    if (parent) {
      const limitErr = reserveAiCall(parent);
      if (limitErr) throw new Error(limitErr);
    }
    const start = idx * LECTURE_CHUNK_SEC;
    const len = known ? Math.min(LECTURE_CHUNK_SEC, params.duration - start) : LECTURE_CHUNK_SEC;
    let segs: LectureSegment[];
    try {
      const audio = params.audioPath ? await extractChunkMp3(params.audioPath, start, Math.max(1, len), signal) : null;
      segs = await transcribeChunk(audio, start, Math.max(1, len), title, context, {
        kind: "video",
        youtubeUrl: params.youtubeUrl,
      });
    } catch (err) {
      if (err instanceof GeminiQuotaError) throw err;
      // Unknown length: a request past the end of the video fails; treat it as the end once we have text.
      if (!known && all.length > 0 && idx > 0) break;
      if (params.youtubeUrl && all.length === 0 && idx === 0 && !(err instanceof YtError)) {
        console.error("youtube gemini read failed:", row.id, err instanceof Error ? err.message : err);
        throw new Error("تعذر قراءة الفيديو. ممكن يكون خاص أو محذوف أو مش متاح للقراءة.");
      }
      throw err;
    }
    if (segs.length === 0) {
      emptyInARow += 1;
      if (!known && emptyInARow >= 1 && all.length > 0) break;
      if (emptyInARow >= 2 && all.length > 0) break;
    } else {
      emptyInARow = 0;
      all.push(...segs);
      // Unknown length and speech stopped early in this chunk: the video ended here, skip the extra probe call.
      if (!known && segs[segs.length - 1].start - start < 120) break;
    }
  }
  if (!known && all.length > 0) {
    const last = all[all.length - 1];
    if (last.start >= MAX_VIDEO_SEC - LECTURE_CHUNK_SEC) {
      all.push({ start: MAX_VIDEO_SEC, text: `(تم تفريغ أول ${formatClock(MAX_VIDEO_SEC)} فقط من الفيديو)` });
    }
  }
  return all;
}
