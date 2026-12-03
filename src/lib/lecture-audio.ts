import { spawn } from "node:child_process";

const FFMPEG = () => process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = () => process.env.FFPROBE_PATH || "ffprobe";

function run(
  cmd: string,
  args: string[],
  opts: { timeoutMs: number; signal?: AbortSignal; collectStdout?: boolean }
): Promise<{ code: number; stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    let proc;
    try {
      proc = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    } catch (err) {
      reject(err);
      return;
    }
    const out: Buffer[] = [];
    let err = "";
    const kill = () => proc.kill("SIGKILL");
    const timer = setTimeout(kill, opts.timeoutMs);
    opts.signal?.addEventListener("abort", kill, { once: true });
    proc.stdout.on("data", (c: Buffer) => {
      if (opts.collectStdout) out.push(c);
    });
    proc.stderr.on("data", (c: Buffer) => {
      if (err.length < 4000) err += c.toString();
    });
    proc.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", kill);
      resolve({ code: code ?? -1, stdout: Buffer.concat(out), stderr: err });
    });
  });
}

/** Duration in seconds via ffprobe (0 when unknown). */
export async function probeDurationSec(filePath: string): Promise<number> {
  const res = await run(
    FFPROBE(),
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", filePath],
    { timeoutMs: 60_000, collectStdout: true }
  );
  const n = Number(res.stdout.toString().trim());
  return res.code === 0 && Number.isFinite(n) && n > 0 ? n : 0;
}

/** Transcode any audio to compact mono AAC (m4a, 48 kbps, faststart so mobile can seek early). */
export async function transcodeToCompactM4a(input: string, output: string, signal?: AbortSignal): Promise<void> {
  const res = await run(
    FFMPEG(),
    [
      "-hide_banner", "-loglevel", "error", "-y", "-i", input,
      "-vn", "-ac", "1", "-ar", "24000", "-c:a", "aac", "-b:a", "48k", "-movflags", "+faststart",
      "-f", "mp4", output,
    ],
    { timeoutMs: 20 * 60_000, signal }
  );
  if (res.code !== 0) {
    throw new Error(`تعذر تحويل الملف الصوتي (ffmpeg ${res.code})${res.stderr ? `: ${res.stderr.slice(0, 200)}` : ""}`);
  }
}

/** One transcription chunk as small mono 16 kHz MP3 (≈2.4 MB per 10 minutes). */
export async function extractChunkMp3(
  input: string,
  startSec: number,
  durationSec: number,
  signal?: AbortSignal
): Promise<Buffer> {
  const res = await run(
    FFMPEG(),
    [
      "-hide_banner", "-loglevel", "error", "-ss", String(startSec), "-t", String(durationSec), "-i", input,
      "-vn", "-ac", "1", "-ar", "16000", "-c:a", "libmp3lame", "-b:a", "32k", "-f", "mp3", "pipe:1",
    ],
    { timeoutMs: 5 * 60_000, signal, collectStdout: true }
  );
  if (res.code !== 0 || res.stdout.length === 0) {
    throw new Error(`تعذر تقطيع الملف الصوتي (ffmpeg ${res.code})`);
  }
  return res.stdout;
}
