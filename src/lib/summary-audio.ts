import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getDb, getLessonSummary } from "./db";
import {
  getPhononConfigSignature,
  getPhononLastError,
  hasPhononConfig,
  synthesizeBlocksWithPhonon,
} from "./phonon-tts";
import {
  resolveSummaryAudioState,
  type SummaryAudioState,
} from "./summary-audio-core";

export type { SummaryAudioState };
import {
  NATURAL_SPEECH_VERSION,
  buildNaturalSummaryBlocks,
  buildSummarySpeech,
  type NaturalSpeechBlock,
  type SpeechPiece,
} from "./summary-speech";

/**
 * Spoken simple-Fusha version of every lesson summary.
 * Phonon (gradium/phonon-40m-ar, CC BY-NC) natural voice ONLY: if Phonon
 * is down generation stays pending for retry — never a substitute/robot
 * voice, and a stale non-Phonon file is never reported playable.
 * Files live next to the database (`data/summary-audio/<folder>-<hash>.mp3`).
 */

function hasNaturalVoiceKeys(): boolean {
  return hasPhononConfig();
}

/** Only a Phonon file may ever play as summary audio. */
function isPhononVoice(voice: string | null | undefined): boolean {
  return String(voice || "").startsWith("phonon:");
}

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS summary_audio (
    folder_id TEXT PRIMARY KEY REFERENCES folders(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL DEFAULT '',
    content_hash TEXT NOT NULL DEFAULT '',
    duration_sec REAL NOT NULL DEFAULT 0,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    voice TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'ready',
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;

let schemaReady = false;
function ensureSchema() {
  if (schemaReady) return;
  getDb().exec(SCHEMA_SQL);
  schemaReady = true;
}

export function getSummaryAudioDir(): string {
  const dbPath = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "rafeeq.db");
  const dir = path.join(path.dirname(dbPath), "summary-audio");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function summaryAudioPath(fileName: string): string {
  return path.join(getSummaryAudioDir(), path.basename(fileName));
}

function ffmpegBin(name: "ffmpeg" | "ffprobe"): string {
  return process.env.FFMPEG_DIR ? path.join(process.env.FFMPEG_DIR, name) : name;
}

function run(
  cmd: string,
  args: string[],
  timeoutMs: number,
  env?: NodeJS.ProcessEnv
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    // low priority so audio work never slows the site down
    const child = process.platform === "linux" ? spawn("nice", ["-n", "10", cmd, ...args], { env }) : spawn(cmd, args, { windowsHide: true, env });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${path.basename(cmd)} timed out`));
    }, timeoutMs);
    child.stdout.on("data", (d) => (stdout += String(d).slice(0, 4000)));
    child.stderr.on("data", (d) => (stderr += String(d).slice(0, 4000)));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function folderTitle(folderId: string): string {
  const row = getDb().prepare("SELECT name FROM folders WHERE id = ?").get(folderId) as { name: string } | undefined;
  return row?.name || "";
}

function speechForFolder(folderId: string): {
  pieces: SpeechPiece[];
  naturalBlocks: NaturalSpeechBlock[];
  hash: string;
} | null {
  const record = getLessonSummary(folderId);
  if (!record) return null;
  const title = folderTitle(folderId);
  const pieces = buildSummarySpeech({ title, content: record.content });
  const naturalBlocks = buildNaturalSummaryBlocks({ title, content: record.content });
  const payload = {
    v: NATURAL_SPEECH_VERSION,
    provider: "phonon", // same fingerprint as existing Phonon summaries: no mass regeneration
    sig: getPhononConfigSignature(),
    naturalBlocks,
  };
  const hash = crypto.createHash("sha1").update(JSON.stringify(payload)).digest("hex");
  return { pieces, naturalBlocks, hash };
}

export interface SummaryAudioInfo {
  state: SummaryAudioState;
  durationSec: number | null;
  updatedAt: string | null;
  /** Stored voice label. Arabic summaries are Phonon ("phonon:…"); legacy
   * labels from before the Phonon-only policy may still exist on old rows. */
  voice: string | null;
  /** True only when the playable file is the natural Phonon voice.
   * Arabic audio is Phonon-only by policy — there is no fallback voice. */
  naturalVoice: boolean;
  /** Why the Phonon voice is not ready yet (pending/retry) — never silent. */
  fallbackReason: string | null;
  /** A natural-voice regeneration is queued/running; old audio keeps playing. */
  regenerating: boolean;
}

interface AudioRow {
  folder_id: string;
  file_name: string;
  content_hash: string;
  duration_sec: number;
  size_bytes: number;
  voice: string;
  status: string;
  error: string;
  updated_at: string;
}

function getRow(folderId: string): AudioRow | undefined {
  ensureSchema();
  return getDb().prepare("SELECT * FROM summary_audio WHERE folder_id = ?").get(folderId) as AudioRow | undefined;
}

// ---------------------------------------------------------------- queue (one at a time, in this process)
interface QueueState {
  queue: string[];
  queued: Set<string>;
  running: string | null;
  lastFail: Map<string, number>;
}
function state(): QueueState {
  const g = globalThis as unknown as { __rafeeqSummaryAudio?: QueueState };
  if (!g.__rafeeqSummaryAudio) g.__rafeeqSummaryAudio = { queue: [], queued: new Set(), running: null, lastFail: new Map() };
  return g.__rafeeqSummaryAudio;
}

const RETRY_AFTER_FAIL_MS = 10 * 60 * 1000;

export function isSummaryAudioPending(folderId: string): boolean {
  const s = state();
  return s.running === folderId || s.queued.has(folderId);
}

/** Computes the status of a folder's audio. With schedule=true it also queues generation when missing or stale. */
export function getSummaryAudioInfo(folderId: string, opts: { schedule?: boolean } = {}): SummaryAudioInfo {
  const speech = speechForFolder(folderId);
  const empty = { voice: null, naturalVoice: false, fallbackReason: null, regenerating: false };
  if (!speech) return { state: "none", durationSec: null, updatedAt: null, ...empty };
  const row = getRow(folderId);
  const hasPlayableFile = Boolean(
    row && isPhononVoice(row.voice) && row.file_name && fs.existsSync(summaryAudioPath(row.file_name))
  );
  const naturalVoice = isPhononVoice(row?.voice);
  const naturalKeys = hasNaturalVoiceKeys();
  // A fallback-voice file (Edge/Gemini) is playable but never "fresh" while
  // natural-voice keys exist: it must be regenerated once available.
  const fresh = Boolean(
    row && row.status === "ready" && row.content_hash === speech.hash && hasPlayableFile &&
    (!naturalKeys || naturalVoice)
  );
  const pending = isSummaryAudioPending(folderId);
  const failedAt = state().lastFail.get(folderId);
  const recentlyFailed = Boolean(failedAt && Date.now() - failedAt <= RETRY_AFTER_FAIL_MS);
  const contentStale = Boolean(row && row.content_hash !== speech.hash);
  // A stale non-Phonon file must be regenerated with Phonon, never played.
  const fallbackRetryDue = Boolean(row && row.file_name && !naturalVoice);
  let queuedNow = false;
  if (
    !fresh && !pending && opts.schedule && !recentlyFailed &&
    (!hasPlayableFile || contentStale || fallbackRetryDue)
  ) {
    queueSummaryAudio(folderId);
    queuedNow = true;
  }
  const resolved = resolveSummaryAudioState({
    fresh,
    hasPlayableFile,
    pending: pending || queuedNow,
    recentlyFailed,
    hasFailedRecord: row?.status === "failed",
  });
  const fallbackReason = row && !naturalVoice
    ? row?.error ||
      getPhononLastError()?.reasonAr ||
      "الصوت الطبيعي بيتجهّز — مش هنبدّله بصوت عادي"
    : null;
  const extra = {
    voice: row?.voice || null,
    naturalVoice,
    fallbackReason,
    regenerating: pending || queuedNow,
  };
  if (resolved === "ready" && row) {
    return { state: "ready", durationSec: row.duration_sec || null, updatedAt: row.updated_at, ...extra };
  }
  return { state: resolved, durationSec: null, updatedAt: null, ...extra };
}

export function queueSummaryAudio(folderId: string, opts: { force?: boolean } = {}): void {
  const s = state();
  if (opts.force) s.lastFail.delete(folderId);
  if (s.queued.has(folderId) || s.running === folderId) return;
  s.queue.push(folderId);
  s.queued.add(folderId);
  void drain();
}

let draining = false;
async function drain() {
  if (draining) return;
  draining = true;
  const s = state();
  try {
    while (s.queue.length > 0) {
      const folderId = s.queue.shift()!;
      s.queued.delete(folderId);
      s.running = folderId;
      try {
        await generateSummaryAudio(folderId);
        s.lastFail.delete(folderId);
      } catch (err) {
        s.lastFail.set(folderId, Date.now());
        const message = (err instanceof Error ? err.message : String(err)).slice(0, 300);
        console.error(`[summary-audio] ${folderId} failed: ${message}`);
        try {
          const now = new Date().toISOString();
          getDb()
            .prepare(
              `INSERT INTO summary_audio (folder_id, status, error, created_at, updated_at) VALUES (?, 'failed', ?, ?, ?)
               ON CONFLICT(folder_id) DO UPDATE SET status = CASE WHEN summary_audio.file_name = '' THEN 'failed' ELSE summary_audio.status END, error = excluded.error, updated_at = excluded.updated_at`
            )
            .run(folderId, message, now, now);
        } catch {
          /* bookkeeping only */
        }
      } finally {
        s.running = null;
      }
    }
  } finally {
    draining = false;
  }
}

async function persistSummaryAudioFile(
  folderId: string,
  hash: string,
  mp3FilePath: string,
  voiceLabel: string,
  errorNote = ""
): Promise<void> {
  let duration = 0;
  try {
    const probe = await run(
      ffmpegBin("ffprobe"),
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3FilePath],
      30 * 1000
    );
    duration = Number(probe.stdout.trim()) || 0;
  } catch {
    /* duration is informational */
  }
  const size = fs.statSync(mp3FilePath).size;
  if (size < 2000) throw new Error("audio too small");

  const safeId = folderId.replace(/[^a-zA-Z0-9_-]/g, "");
  const fileName = `${safeId}-${hash.slice(0, 8)}.mp3`;
  const dest = summaryAudioPath(fileName);
  fs.copyFileSync(mp3FilePath, `${dest}.part`);
  fs.renameSync(`${dest}.part`, dest);

  const previous = getRow(folderId);
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO summary_audio (folder_id, file_name, content_hash, duration_sec, size_bytes, voice, status, error, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ready', ?, ?, ?)
       ON CONFLICT(folder_id) DO UPDATE SET file_name = excluded.file_name, content_hash = excluded.content_hash,
         duration_sec = excluded.duration_sec, size_bytes = excluded.size_bytes, voice = excluded.voice,
         status = 'ready', error = excluded.error, updated_at = excluded.updated_at`
    )
    .run(folderId, fileName, hash, duration, size, voiceLabel, errorNote.slice(0, 300), now, now);
  if (previous?.file_name && previous.file_name !== fileName) {
    try {
      fs.unlinkSync(summaryAudioPath(previous.file_name));
    } catch {
      /* old file already gone */
    }
  }
}

async function generateSummaryAudio(folderId: string): Promise<void> {
  ensureSchema();
  const speech = speechForFolder(folderId);
  if (!speech) return;
  const { hash } = speech;
  const existing = getRow(folderId);
  const hasPlayableFile = Boolean(
    existing && existing.file_name && fs.existsSync(summaryAudioPath(existing.file_name))
  );
  let naturalFailureReason = "";
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-sumaudio-"));
  try {
    // Phonon natural voice ONLY. Any failure (or missing config) stays
    // pending for retry and is never substituted with another voice.
    if (hasPhononConfig() && speech.naturalBlocks.length > 0) {
      const phRes = await synthesizeBlocksWithPhonon(
        speech.naturalBlocks.map((b) => ({
          text: b.text,
          pauseAfterMs: b.pauseAfterMs,
        }))
      );
      if (phRes && phRes.buffer.length >= 2000) {
        const outPh = path.join(work, "final-ph.mp3");
        fs.writeFileSync(outPh, phRes.buffer);
        await persistSummaryAudioFile(folderId, hash, outPh, `phonon:${phRes.model}`);
        return;
      }
    }
    naturalFailureReason =
      getPhononLastError()?.reasonAr ||
      "الصوت الطبيعي المحلي (فونون) ما اشتغلش المرة دي، هنحاول تاني تلقائياً";
    console.error(`[summary-audio] ${folderId} phonon pending: ${naturalFailureReason}`);
    if (existing) {
      getDb()
        .prepare("UPDATE summary_audio SET error = ?, updated_at = ? WHERE folder_id = ?")
        .run(naturalFailureReason.slice(0, 300), new Date().toISOString(), folderId);
    }
    throw new Error(naturalFailureReason);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** Resolves the playable file of a folder, or null when it is not ready. */
export function getReadySummaryAudio(folderId: string): { filePath: string; size: number; updatedAt: string } | null {
  const info = getSummaryAudioInfo(folderId);
  if (info.state !== "ready") return null;
  const row = getRow(folderId);
  if (!row) return null;
  const filePath = summaryAudioPath(row.file_name);
  try {
    return { filePath, size: fs.statSync(filePath).size, updatedAt: row.updated_at };
  } catch {
    return null;
  }
}

export function removeSummaryAudio(folderId: string): void {
  ensureSchema();
  const row = getRow(folderId);
  if (row?.file_name) {
    try {
      fs.unlinkSync(summaryAudioPath(row.file_name));
    } catch {
      /* already gone */
    }
  }
  getDb().prepare("DELETE FROM summary_audio WHERE folder_id = ?").run(folderId);
}

/** Queues missing/stale summary audio. Skips boot-time sweeps when natural-voice keys are active unless forced. */
export function sweepSummaryAudio(): number {
  ensureSchema();
  if (hasNaturalVoiceKeys() && process.env.SUMMARY_AUDIO_SWEEP !== "force") {
    return 0;
  }
  const rows = getDb().prepare("SELECT folder_id FROM lesson_summaries").all() as Array<{ folder_id: string }>;
  let queued = 0;
  for (const r of rows) {
    const info = getSummaryAudioInfo(r.folder_id, { schedule: true });
    if (info.state === "pending") queued++;
  }
  return queued;
}
