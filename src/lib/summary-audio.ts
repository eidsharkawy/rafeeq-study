import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getDb, getLessonSummary } from "./db";
import {
  AR_VOICE,
  EN_VOICE,
  SPEECH_RATE,
  SPEECH_VERSION,
  buildSummarySpeech,
  type SpeechPiece,
} from "./summary-speech";

/**
 * Spoken (Arabic) version of every lesson summary, made with the free Edge neural TTS
 * (ar-EG-SalmaNeural, same voice as the times-table clips). English words use an English voice.
 * Files live next to the database (data/summary-audio/<folder>.mp3) and are only served through
 * the authenticated route /api/folders/<id>/summary/audio. No Gemini involved.
 */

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

const EDGE_LIB_DIR = "/opt/rafeeq-tools/edge-lib";

/** Python with the edge-tts package: EDGE_TTS_PYTHON if set, else python3 (+ the shared lib folder on the server). */
function pythonBin(): string {
  return process.env.EDGE_TTS_PYTHON || "python3";
}

function pythonEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  const lib = process.env.EDGE_TTS_LIB || EDGE_LIB_DIR;
  if (fs.existsSync(lib)) env.PYTHONPATH = env.PYTHONPATH ? `${lib}:${env.PYTHONPATH}` : lib;
  return env;
}

function ffmpegBin(name: "ffmpeg" | "ffprobe"): string {
  return process.env.FFMPEG_DIR ? path.join(process.env.FFMPEG_DIR, name) : name;
}

/** Synthesizes every clip of a manifest (Edge TTS, retries inside). Source is passed with -c so nothing needs deploying. */
const SYNTH_PY = `
import asyncio, json, os, sys
import edge_tts

async def main():
    m = json.load(open(sys.argv[1], encoding="utf-8"))
    sem = asyncio.Semaphore(int(m.get("concurrency", 4)))
    async def one(it):
        async with sem:
            err = None
            for attempt in range(1, 5):
                try:
                    await edge_tts.Communicate(it["text"], it["voice"], rate=m["rate"]).save(it["out"])
                    if os.path.getsize(it["out"]) < 400:
                        raise RuntimeError("clip too small")
                    return None
                except Exception as e:
                    err = e
                    await asyncio.sleep(0.8 * attempt)
            return "%s: %s" % (it["id"], err)
    res = await asyncio.gather(*[one(i) for i in m["items"]])
    bad = [r for r in res if r]
    if bad:
        print("\\n".join(bad[:5]), file=sys.stderr)
        sys.exit(1)

asyncio.run(main())
`;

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

function speechForFolder(folderId: string): { pieces: SpeechPiece[]; hash: string } | null {
  const record = getLessonSummary(folderId);
  if (!record) return null;
  const pieces = buildSummarySpeech({ title: folderTitle(folderId), content: record.content });
  const hash = crypto
    .createHash("sha1")
    .update(JSON.stringify({ v: SPEECH_VERSION, ar: AR_VOICE, en: EN_VOICE, rate: SPEECH_RATE, pieces }))
    .digest("hex");
  return { pieces, hash };
}

export type SummaryAudioState = "ready" | "pending" | "failed" | "none";
export interface SummaryAudioInfo {
  state: SummaryAudioState;
  durationSec: number | null;
  updatedAt: string | null;
}

interface AudioRow {
  folder_id: string;
  file_name: string;
  content_hash: string;
  duration_sec: number;
  size_bytes: number;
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
  if (!speech) return { state: "none", durationSec: null, updatedAt: null };
  const row = getRow(folderId);
  const fresh = row && row.status === "ready" && row.content_hash === speech.hash && fs.existsSync(summaryAudioPath(row.file_name));
  if (fresh && row) return { state: "ready", durationSec: row.duration_sec || null, updatedAt: row.updated_at };
  if (isSummaryAudioPending(folderId)) return { state: "pending", durationSec: null, updatedAt: null };
  if (opts.schedule) {
    const failedAt = state().lastFail.get(folderId);
    if (!failedAt || Date.now() - failedAt > RETRY_AFTER_FAIL_MS) {
      queueSummaryAudio(folderId);
      return { state: "pending", durationSec: null, updatedAt: null };
    }
  }
  return {
    state: state().lastFail.has(folderId) || row?.status === "failed" ? "failed" : "none",
    durationSec: null,
    updatedAt: null,
  };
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

async function generateSummaryAudio(folderId: string): Promise<void> {
  ensureSchema();
  const speech = speechForFolder(folderId);
  if (!speech) return;
  const { hash } = speech;
  // Punctuation-only pieces (a lone "؟") make Edge TTS return no audio and fail the whole summary: skip them.
  const speakable = (t: string) => /[A-Za-z0-9\u0621-\u063A\u0641-\u064A\u0671-\u06D3]/.test(t);
  const pieces = speech.pieces.filter((p) => p.kind !== "speech" || speakable(p.text));

  const work = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-sumaudio-"));
  try {
    // unique clips
    const clipIds = new Map<string, string>();
    const items: Array<{ id: string; text: string; voice: string; out: string }> = [];
    for (const p of pieces) {
      if (p.kind !== "speech") continue;
      const key = `${p.lang}\u0000${p.text}`;
      if (clipIds.has(key)) continue;
      const id = `c${clipIds.size}`;
      clipIds.set(key, id);
      items.push({ id, text: p.text, voice: p.lang === "ar" ? AR_VOICE : EN_VOICE, out: path.join(work, `${id}.mp3`) });
    }
    if (items.length === 0) throw new Error("no speech in summary");
    const manifest = path.join(work, "manifest.json");
    fs.writeFileSync(manifest, JSON.stringify({ rate: SPEECH_RATE, concurrency: 6, items }));
    const synth = await run(pythonBin(), ["-c", SYNTH_PY, manifest], 10 * 60 * 1000, pythonEnv());
    if (synth.code !== 0) throw new Error(`tts failed: ${synth.stderr.trim().split("\n").slice(-2).join(" | ") || synth.code}`);

    // silence clips (same format as the speech clips)
    const silenceFiles = new Map<number, string>();
    const silenceFor = async (ms: number) => {
      const rounded = Math.max(100, Math.round(ms / 50) * 50);
      let file = silenceFiles.get(rounded);
      if (!file) {
        file = path.join(work, `s${rounded}.mp3`);
        const r = await run(
          ffmpegBin("ffmpeg"),
          ["-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", String(rounded / 1000), "-c:a", "libmp3lame", "-b:a", "48k", "-ar", "24000", "-ac", "1", file],
          60 * 1000
        );
        if (r.code !== 0) throw new Error("ffmpeg silence failed");
        silenceFiles.set(rounded, file);
      }
      return file;
    };

    const lines: string[] = [];
    for (const p of pieces) {
      if (p.kind === "speech") lines.push(`file '${path.join(work, `${clipIds.get(`${p.lang}\u0000${p.text}`)}.mp3`)}'`);
      else lines.push(`file '${await silenceFor(p.ms)}'`);
    }
    const list = path.join(work, "list.txt");
    fs.writeFileSync(list, lines.join("\n"));
    const out = path.join(work, "final.mp3");
    const concat = await run(
      ffmpegBin("ffmpeg"),
      ["-y", "-f", "concat", "-safe", "0", "-i", list, "-c:a", "libmp3lame", "-b:a", "48k", "-ar", "24000", "-ac", "1", out],
      5 * 60 * 1000
    );
    if (concat.code !== 0 || !fs.existsSync(out)) throw new Error("ffmpeg concat failed");

    let duration = 0;
    try {
      const probe = await run(ffmpegBin("ffprobe"), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out], 30 * 1000);
      duration = Number(probe.stdout.trim()) || 0;
    } catch {
      /* duration is informational */
    }
    const size = fs.statSync(out).size;
    if (size < 2000) throw new Error("audio too small");

    const safeId = folderId.replace(/[^a-zA-Z0-9_-]/g, "");
    const fileName = `${safeId}-${hash.slice(0, 8)}.mp3`;
    const dest = summaryAudioPath(fileName);
    fs.copyFileSync(out, `${dest}.part`);
    fs.renameSync(`${dest}.part`, dest);

    const previous = getRow(folderId);
    const now = new Date().toISOString();
    getDb()
      .prepare(
        `INSERT INTO summary_audio (folder_id, file_name, content_hash, duration_sec, size_bytes, voice, status, error, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'ready', '', ?, ?)
         ON CONFLICT(folder_id) DO UPDATE SET file_name = excluded.file_name, content_hash = excluded.content_hash,
           duration_sec = excluded.duration_sec, size_bytes = excluded.size_bytes, voice = excluded.voice,
           status = 'ready', error = '', updated_at = excluded.updated_at`
      )
      .run(folderId, fileName, hash, duration, size, `${AR_VOICE}+${EN_VOICE}`, now, now);
    if (previous?.file_name && previous.file_name !== fileName) {
      try {
        fs.unlinkSync(summaryAudioPath(previous.file_name));
      } catch {
        /* old file already gone */
      }
    }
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

/** Queues every summary whose audio is missing or out of date. Safe to call repeatedly. */
export function sweepSummaryAudio(): number {
  ensureSchema();
  const rows = getDb().prepare("SELECT folder_id FROM lesson_summaries").all() as Array<{ folder_id: string }>;
  let queued = 0;
  for (const r of rows) {
    const info = getSummaryAudioInfo(r.folder_id, { schedule: true });
    if (info.state === "pending") queued++;
  }
  return queued;
}
