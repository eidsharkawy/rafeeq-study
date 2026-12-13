import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getDb, getLessonSummary } from "./db";
import {
  getElevenLabsConfigSignature,
  getElevenLabsLastError,
  getElevenLabsLongModel,
  getElevenLabsVoice,
  hasElevenLabsKeys,
  splitTextForElevenLabs,
  synthesizeBlocksWithElevenLabs,
} from "./elevenlabs";
import { synthesizeEgyptianSpeechWithGemini } from "./gemini";
import {
  getOpenAiTtsConfigSignature,
  getOpenAiTtsLastError,
  hasOpenAiTtsKeys,
  synthesizeBlocksWithOpenAiTts,
} from "./openai-tts";
import {
  getPhononConfigSignature,
  getPhononLastError,
  hasPhononConfig,
  synthesizeBlocksWithPhonon,
} from "./phonon-tts";
import {
  isNaturalSummaryVoice,
  normalizeEdgeRate,
  resolveSummaryAudioState,
  shouldRetryNaturalVoice,
  type SummaryAudioState,
} from "./summary-audio-core";

export type { SummaryAudioState };
import { concatAndMasterMp3Clips, transcodeWavToMp3 } from "./media-storage";
import {
  AR_VOICE,
  EN_VOICE,
  NATURAL_SPEECH_VERSION,
  SPEECH_VERSION,
  buildNaturalSummaryBlocks,
  buildSummarySpeech,
  type NaturalSpeechBlock,
  type SpeechPiece,
} from "./summary-speech";

/**
 * Spoken (Egyptian Arabic) version of every lesson summary.
 * Tier 0 / Primary: Phonon (gradium/phonon-40m-ar, CC BY-NC) local service on this server.
 * Fallback 0: OpenAI (`gpt-4o-mini-tts`) natural human-like narration mastered to 128k 44.1kHz MP3.
 * Fallback 1: ElevenLabs (`eleven_v3`) if keys are configured.
 * Fallback 2: Gemini 2.5 Flash Preview TTS (Egyptian Cairene voice).
 * Fallback 3: Free Edge neural TTS (`ar-EG-SalmaNeural`).
 * Files live next to the database (`data/summary-audio/<folder>-<hash>.mp3`).
 */

function hasNaturalVoiceKeys(): boolean {
  return hasPhononConfig() || hasOpenAiTtsKeys() || hasElevenLabsKeys();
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
  const usingPhonon = hasPhononConfig();
  const usingOpenAi = !usingPhonon && hasOpenAiTtsKeys();
  const usingElevenLabs = !usingPhonon && !usingOpenAi && hasElevenLabsKeys();
  const payload = usingPhonon
    ? {
        v: NATURAL_SPEECH_VERSION,
        provider: "phonon",
        sig: getPhononConfigSignature(),
        naturalBlocks,
      }
    : usingOpenAi
      ? {
          v: NATURAL_SPEECH_VERSION,
          provider: "openai",
          sig: getOpenAiTtsConfigSignature(),
          naturalBlocks,
        }
      : usingElevenLabs
        ? {
            v: NATURAL_SPEECH_VERSION,
            provider: "elevenlabs",
            sig: getElevenLabsConfigSignature(),
            naturalBlocks,
          }
        : {
            v: SPEECH_VERSION,
            provider: "gemini-edge",
            ar: AR_VOICE,
            en: EN_VOICE,
            // hash payload only (kept as-is so ready audio stays fresh); synthesis uses normalizeEdgeRate
            rate: "0%",
            naturalBlocks,
            pieces,
          };
  const hash = crypto.createHash("sha1").update(JSON.stringify(payload)).digest("hex");
  return { pieces, naturalBlocks, hash };
}

export interface SummaryAudioInfo {
  state: SummaryAudioState;
  durationSec: number | null;
  updatedAt: string | null;
  /** Stored voice label, e.g. "elevenlabs:eleven_v3:…" or "ar-EG-SalmaNeural+…". */
  voice: string | null;
  /** True only when the playable file is the natural ElevenLabs voice. */
  naturalVoice: boolean;
  /** Why the natural voice is not in use yet (quota etc.) — never silent. */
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
    row && row.file_name && fs.existsSync(summaryAudioPath(row.file_name))
  );
  const naturalVoice = isNaturalSummaryVoice(row?.voice);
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
  const fallbackRetryDue = hasPlayableFile && !naturalVoice && shouldRetryNaturalVoice({
    voice: row?.voice, hasNaturalVoiceKeys: naturalKeys, updatedAt: row?.updated_at,
  });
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
  const fallbackReason = hasPlayableFile && !naturalVoice && naturalKeys
    ? row?.error ||
      (hasPhononConfig() ? getPhononLastError()?.reasonAr : null) ||
      (hasOpenAiTtsKeys() ? getOpenAiTtsLastError()?.reasonAr : null) ||
      (hasElevenLabsKeys() ? getElevenLabsLastError()?.reasonAr : null) ||
      "ده صوت عادي مؤقت — الصوت الطبيعي هيتجدد تلقائياً أول ما يبقى متاح"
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
    // Tier 0: Phonon local service (Arabic blocks only), primary voice.
    // Any failure returns null and the chain below continues without an error.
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
      naturalFailureReason =
        getPhononLastError()?.reasonAr ||
        "الصوت الطبيعي المحلي (فونون) ما اشتغلش المرة دي، هنحاول تاني تلقائياً";
      console.error(`[summary-audio] ${folderId} phonon failed: ${naturalFailureReason}`);
      // Phonon is the summary voice: a failure stays pending for retry and
      // is never substituted with an ordinary/fallback voice. Any previous
      // file keeps its old (stale) hash, so it is not reported as fresh.
      if (existing) {
        getDb()
          .prepare("UPDATE summary_audio SET error = ?, updated_at = ? WHERE folder_id = ?")
          .run(naturalFailureReason.slice(0, 300), new Date().toISOString(), folderId);
      }
      throw new Error(naturalFailureReason);
    }

    // Tier 1: OpenAI (`gpt-4o-mini-tts`) natural Egyptian narration
    if (hasOpenAiTtsKeys() && speech.naturalBlocks.length > 0) {
      const oaRes = await synthesizeBlocksWithOpenAiTts(
        speech.naturalBlocks.map((b) => ({
          text: b.text,
          role: "ar" as const,
          pauseAfterMs: b.pauseAfterMs,
        }))
      );
      if (oaRes && oaRes.buffer.length >= 2000) {
        const outOa = path.join(work, "final-oa.mp3");
        fs.writeFileSync(outOa, oaRes.buffer);
        await persistSummaryAudioFile(
          folderId,
          hash,
          outOa,
          `openai:${oaRes.model}:${oaRes.voice}`
        );
        return;
      }
      naturalFailureReason =
        getOpenAiTtsLastError()?.reasonAr ||
        "الصوت الطبيعي (OpenAI) ما اشتغلش المرة دي، هنحاول تاني تلقائياً";
      console.error(`[summary-audio] ${folderId} openai failed: ${naturalFailureReason}`);
    }

    // Tier 2: ElevenLabs human-like neural narration (Egyptian Arabic flow)
    if (hasElevenLabsKeys() && speech.naturalBlocks.length > 0) {
      const arVoice = getElevenLabsVoice("ar");
      const longModel = getElevenLabsLongModel();
      const elRes = await synthesizeBlocksWithElevenLabs(
        speech.naturalBlocks.map((b) => ({
          text: b.text,
          voiceId: arVoice,
          pauseAfterMs: b.pauseAfterMs,
        })),
        {
          modelId: longModel,
          fallbackModels: ["eleven_multilingual_v2", "eleven_flash_v2_5"],
          languageCode: "ar",
        }
      );
      if (elRes && elRes.buffer.length >= 2000) {
        const outEl = path.join(work, "final-el.mp3");
        fs.writeFileSync(outEl, elRes.buffer);
        await persistSummaryAudioFile(
          folderId,
          hash,
          outEl,
          `elevenlabs:${elRes.modelId}:${elRes.voiceId}`
        );
        return;
      }
      const elReason =
        getElevenLabsLastError()?.reasonAr ||
        "الصوت الطبيعي (ElevenLabs) ما اشتغلش المرة دي، هنحاول تاني تلقائياً";
      if (!naturalFailureReason) naturalFailureReason = elReason;
      console.error(`[summary-audio] ${folderId} elevenlabs failed: ${elReason}`);
    }

    if (hasNaturalVoiceKeys() && hasPlayableFile && existing && existing.content_hash === hash) {
      // Keep the old audio playing; just stamp the reason + time so the
      // natural-voice retry is spaced out (see shouldRetryNaturalVoice)
      // instead of re-synthesizing a fallback on every attempt.
      getDb().prepare("UPDATE summary_audio SET error = ?, updated_at = ? WHERE folder_id = ?")
        .run(naturalFailureReason.slice(0, 300), new Date().toISOString(), folderId);
      return;
    }

    // Tier 3: Gemini 2.5 Flash Preview TTS (Egyptian Cairene voice)
    if (speech.naturalBlocks.length > 0) {
      try {
        const joinedNatural = speech.naturalBlocks.map((b) => b.text).join("\n\n");
        const chunks = splitTextForElevenLabs(joinedNatural, 1800);
        const clips: Array<{ buffer: Buffer; pauseAfterMs: number }> = [];
        let geminiOk = chunks.length > 0;
        for (let i = 0; i < chunks.length; i++) {
          const wav = await synthesizeEgyptianSpeechWithGemini(chunks[i], {
            voiceName: "Sulafat",
            timeoutMs: 60_000,
          });
          if (!wav) {
            geminiOk = false;
            break;
          }
          const mp3 = await transcodeWavToMp3(wav);
          if (!mp3) {
            geminiOk = false;
            break;
          }
          clips.push({ buffer: mp3, pauseAfterMs: i < chunks.length - 1 ? 250 : 0 });
        }
        if (geminiOk && clips.length > 0) {
          const mastered = await concatAndMasterMp3Clips(clips);
          if (mastered.length >= 2000) {
            const outGem = path.join(work, "final-gemini.mp3");
            fs.writeFileSync(outGem, mastered);
            await persistSummaryAudioFile(folderId, hash, outGem, "gemini-tts:Sulafat", naturalFailureReason);
            return;
          }
        }
      } catch {
        // Fall through cleanly to Edge TTS emergency fallback
      }
    }

    // Tier 4: Edge TTS fallback (punctuation-only pieces skipped)
    const speakable = (t: string) => /[A-Za-z0-9\u0621-\u063A\u0641-\u064A\u0671-\u06D3]/.test(t);
    const pieces = speech.pieces.filter((p) => p.kind !== "speech" || speakable(p.text));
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
    fs.writeFileSync(manifest, JSON.stringify({ rate: normalizeEdgeRate("0%"), concurrency: 6, items }));
    const synth = await run(pythonBin(), ["-c", SYNTH_PY, manifest], 10 * 60 * 1000, pythonEnv());
    if (synth.code !== 0) throw new Error(`tts failed: ${synth.stderr.trim().split("\n").slice(-2).join(" | ") || synth.code}`);

    const silenceFiles = new Map<number, string>();
    const silenceFor = async (ms: number) => {
      const rounded = Math.max(100, Math.round(ms / 50) * 50);
      let file = silenceFiles.get(rounded);
      if (!file) {
        file = path.join(work, `s${rounded}.mp3`);
        const r = await run(
          ffmpegBin("ffmpeg"),
          ["-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", String(rounded / 1000), "-c:a", "libmp3lame", "-b:a", "64k", "-ar", "24000", "-ac", "1", file],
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
      ["-y", "-f", "concat", "-safe", "0", "-i", list, "-c:a", "libmp3lame", "-b:a", "128k", "-ar", "44100", "-ac", "1", out],
      5 * 60 * 1000
    );
    if (concat.code !== 0 || !fs.existsSync(out)) throw new Error("ffmpeg concat failed");

    await persistSummaryAudioFile(folderId, hash, out, `${AR_VOICE}+${EN_VOICE}`, naturalFailureReason);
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
