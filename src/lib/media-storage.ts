import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";

export function getMediaDir(): string {
  const dbPath =
    process.env.DATABASE_PATH || path.join(process.cwd(), "data", "rafeeq.db");
  const dir = path.join(path.dirname(dbPath), "lesson-media");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function safeFileName(mediaId: string, ext: string): string {
  const safeId = mediaId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  return `${safeId}.${safeExt}`;
}

export function saveMediaBuffer(mediaId: string, ext: string, buffer: Buffer): string {
  const fileName = safeFileName(mediaId, ext);
  const fullPath = path.join(getMediaDir(), fileName);
  fs.writeFileSync(fullPath, buffer, { flag: "wx" });
  return fileName;
}

export class UploadTooLargeError extends Error {}

/**
 * Streams a request body to <mediaDir>/<id>.<ext>.part without buffering it in memory.
 * Aborts (and removes the partial file) once more than maxBytes arrive.
 */
export async function streamBodyToTempFile(
  body: ReadableStream<Uint8Array>,
  mediaId: string,
  ext: string,
  maxBytes: number
): Promise<{ tempPath: string; finalName: string; bytes: number; head: Buffer }> {
  const finalName = safeFileName(mediaId, ext);
  const tempPath = path.join(getMediaDir(), `${finalName}.part`);
  let bytes = 0;
  const headChunks: Buffer[] = [];
  let headLen = 0;

  const counter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        cb(new UploadTooLargeError("too large"));
        return;
      }
      if (headLen < 64) {
        headChunks.push(chunk.subarray(0, 64 - headLen));
        headLen += Math.min(chunk.length, 64 - headLen);
      }
      cb(null, chunk);
    },
  });

  try {
    await pipeline(
      Readable.fromWeb(body as unknown as NodeWebReadableStream<Uint8Array>),
      counter,
      fs.createWriteStream(tempPath, { flags: "wx" })
    );
  } catch (err) {
    try {
      fs.unlinkSync(tempPath);
    } catch {
      // ignore
    }
    throw err;
  }

  return { tempPath, finalName, bytes, head: Buffer.concat(headChunks) };
}

export function finalizeTempFile(tempPath: string, finalName: string) {
  fs.renameSync(tempPath, path.join(getMediaDir(), finalName));
}

export function removeTempFile(tempPath: string) {
  try {
    fs.unlinkSync(tempPath);
  } catch {
    // ignore
  }
}

export type MediaContainer = "mp3" | "aac" | "wav" | "isobmff" | "ogg" | "webm";

/** Identify the real container from the first bytes (magic numbers), ignoring the claimed type. */
export function detectContainer(head: Buffer): MediaContainer | null {
  if (head.length < 12) return null;
  const ascii = (a: number, b: number) => head.subarray(a, b).toString("latin1");
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return "wav";
  if (ascii(0, 4) === "OggS") return "ogg";
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "webm";
  if (["ftyp", "moov", "mdat", "free", "wide", "skip", "pnot"].includes(ascii(4, 8))) return "isobmff";
  if (ascii(0, 3) === "ID3") return "mp3";
  if (ascii(0, 4) === "ADIF") return "aac";
  if (head[0] === 0xff && (head[1] & 0xe0) === 0xe0) {
    const layer = (head[1] >> 1) & 0x03;
    return layer === 0 ? "aac" : "mp3";
  }
  return null;
}

export function resolveMediaFilePath(fileName: string): string | null {
  if (!fileName) return null;
  const safeName = path.basename(fileName);
  if (!safeName || safeName.endsWith(".part")) return null;
  const fullPath = path.join(getMediaDir(), safeName);
  return fs.existsSync(fullPath) ? fullPath : null;
}

export function deleteMediaFile(fileName: string): void {
  const fullPath = resolveMediaFilePath(fileName);
  if (fullPath) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function deleteMediaFiles(fileNames: string[] | undefined): void {
  for (const f of fileNames || []) deleteMediaFile(f);
}

export function ensureWavBuffer(buffer: Buffer, mimeType: string): Buffer {
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString("ascii") === "RIFF") {
    return buffer;
  }

  // Raw PCM (e.g. audio/L16;codec=pcm;rate=24000) -> wrap in 44-byte RIFF/WAVE header
  const rateMatch = String(mimeType || "").match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = buffer.length;

  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // Subchunk1Size (PCM)
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, buffer]);
}

function runFfmpegBuffer(
  args: string[],
  input: Buffer,
  timeoutMs: number
): Promise<Buffer | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v: Buffer | null) => {
      if (!settled) {
        settled = true;
        resolve(v);
      }
    };
    let proc;
    try {
      proc = spawn(
        process.env.FFMPEG_PATH || "ffmpeg",
        args,
        { stdio: ["pipe", "pipe", "ignore"], windowsHide: true }
      );
    } catch {
      done(null);
      return;
    }
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      done(null);
    }, timeoutMs);
    proc.on("error", () => {
      clearTimeout(timer);
      done(null);
    });
    proc.stdout.on("data", (c: Buffer) => chunks.push(c));
    proc.on("close", (code) => {
      clearTimeout(timer);
      const out = Buffer.concat(chunks);
      done(code === 0 && out.length > 0 ? out : null);
    });
    proc.stdin.on("error", () => {
      // ignore EPIPE when ffmpeg exits early
    });
    proc.stdin.end(input);
  });
}

function runFfmpegCommand(
  args: string[],
  opts: { cwd?: string; timeoutMs: number }
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    let proc;
    try {
      proc = spawn(
        process.env.FFMPEG_PATH || "ffmpeg",
        args,
        { stdio: ["ignore", "ignore", "ignore"], cwd: opts.cwd, windowsHide: true }
      );
    } catch {
      done(false);
      return;
    }
    const timer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
        // ignore
      }
      done(false);
    }, opts.timeoutMs);
    proc.on("error", () => {
      clearTimeout(timer);
      done(false);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      done(code === 0);
    });
  });
}

/**
 * Compress and master a WAV buffer to 128 kbps 44.1kHz mono MP3 using ffmpeg when available.
 * Falls back cleanly without loudnorm if needed, or returns null when ffmpeg is missing.
 */
export async function transcodeWavToMp3(wav: Buffer, timeoutMs = 60000): Promise<Buffer | null> {
  const mastered = await runFfmpegBuffer(
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      "pipe:0",
      "-vn",
      "-af",
      "loudnorm=I=-16:TP=-1.5:LRA=11",
      "-ac",
      "1",
      "-ar",
      "44100",
      "-codec:a",
      "libmp3lame",
      "-b:a",
      "128k",
      "-f",
      "mp3",
      "pipe:1",
    ],
    wav,
    timeoutMs
  );
  if (mastered) return mastered;

  return runFfmpegBuffer(
    ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-vn", "-ac", "1", "-ar", "44100", "-codec:a", "libmp3lame", "-b:a", "128k", "-f", "mp3", "pipe:1"],
    wav,
    timeoutMs
  );
}

/**
 * Decode an MP3 buffer into 24 kHz mono PCM WAV for downstream tools such as video composition.
 */
export function transcodeMp3ToWav(mp3: Buffer, timeoutMs = 60000): Promise<Buffer | null> {
  return runFfmpegBuffer(
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      "pipe:0",
      "-vn",
      "-ac",
      "1",
      "-ar",
      "24000",
      "-c:a",
      "pcm_s16le",
      "-f",
      "wav",
      "pipe:1",
    ],
    mp3,
    timeoutMs
  );
}

/**
 * Stitch MP3 speech clips with clean silences and master to studio 44.1 kHz mono 128 kbps MP3.
 * Uses relative paths in `list.txt` inside a temp directory so Windows paths never fail.
 */
export async function concatAndMasterMp3Clips(
  clips: Array<{ buffer: Buffer; pauseAfterMs?: number }>,
  timeoutMs = 180000
): Promise<Buffer> {
  if (clips.length === 0) {
    throw new Error("لا توجد مقاطع صوتية للدمج");
  }

  const singleNoPause = clips.length === 1 && (!clips[0].pauseAfterMs || clips[0].pauseAfterMs < 80);
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-master-"));
  try {
    const lines: string[] = [];
    const silenceCache = new Map<number, string>();

    for (let i = 0; i < clips.length; i++) {
      const clipName = `clip-${String(i).padStart(4, "0")}.mp3`;
      fs.writeFileSync(path.join(workDir, clipName), clips[i].buffer);
      lines.push(`file '${clipName}'`);

      const pauseMs = clips[i].pauseAfterMs ?? 0;
      if (pauseMs >= 80 && i < clips.length - 1) {
        const rounded = Math.max(100, Math.round(pauseMs / 50) * 50);
        let silName = silenceCache.get(rounded);
        if (!silName) {
          silName = `sil-${rounded}.mp3`;
          const okSil = await runFfmpegCommand(
            [
              "-hide_banner",
              "-loglevel",
              "error",
              "-y",
              "-f",
              "lavfi",
              "-i",
              "anullsrc=r=44100:cl=mono",
              "-t",
              (rounded / 1000).toFixed(3),
              "-c:a",
              "libmp3lame",
              "-b:a",
              "128k",
              "-ar",
              "44100",
              "-ac",
              "1",
              silName,
            ],
            { cwd: workDir, timeoutMs: 30000 }
          );
          if (!okSil) {
            if (singleNoPause) return clips[0].buffer;
            throw new Error("تعذر تجهيز فواصل الصمت الصوتية");
          }
          silenceCache.set(rounded, silName);
        }
        lines.push(`file '${silName}'`);
      }
    }

    const listPath = path.join(workDir, "list.txt");
    fs.writeFileSync(listPath, lines.join("\n"));

    const outName = "mastered.mp3";
    const okMaster = await runFfmpegCommand(
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        "list.txt",
        "-af",
        "loudnorm=I=-16:TP=-1.5:LRA=11",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        "-ar",
        "44100",
        "-ac",
        "1",
        outName,
      ],
      { cwd: workDir, timeoutMs }
    );

    if (okMaster && fs.existsSync(path.join(workDir, outName))) {
      const buf = fs.readFileSync(path.join(workDir, outName));
      if (buf.length >= 400) return buf;
    }

    // Fallback without loudnorm filter
    const okPlain = await runFfmpegCommand(
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        "list.txt",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "128k",
        "-ar",
        "44100",
        "-ac",
        "1",
        outName,
      ],
      { cwd: workDir, timeoutMs }
    );

    if (okPlain && fs.existsSync(path.join(workDir, outName))) {
      const buf = fs.readFileSync(path.join(workDir, outName));
      if (buf.length >= 400) return buf;
    }

    if (singleNoPause) {
      return clips[0].buffer;
    }
    return Buffer.concat(clips.map((c) => c.buffer));
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
