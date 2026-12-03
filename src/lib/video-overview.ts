import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getMediaDir } from "./media-storage";
import { renderSlidePng, type SlideContent } from "./video-slides";

/**
 * "فيديو شرح" pipeline: narration WAV + slide PNGs -> small H.264/AAC MP4 (720p, CRF 28).
 * Work happens in a temp folder inside the media dir (same filesystem, so the final rename is atomic).
 */

export interface VideoBuildResult {
  tempPath: string;
  workDir: string;
  bytes: number;
  durationSec: number;
  slideDurations: number[];
}

const FFMPEG = () => process.env.FFMPEG_PATH || "ffmpeg";

/** Duration of a PCM WAV buffer (walks RIFF chunks). */
export function wavDurationSec(wav: Buffer): number {
  if (wav.length < 12 || wav.subarray(0, 4).toString("ascii") !== "RIFF") return 0;
  let off = 12;
  let byteRate = 0;
  while (off + 8 <= wav.length) {
    const id = wav.subarray(off, off + 4).toString("ascii");
    const size = wav.readUInt32LE(off + 4);
    if (id === "fmt ") byteRate = wav.readUInt32LE(off + 16);
    if (id === "data") {
      const dataSize = Math.min(size, wav.length - off - 8);
      return byteRate > 0 ? dataSize / byteRate : 0;
    }
    off += 8 + size + (size % 2);
  }
  return 0;
}

function runFfmpeg(args: string[], signal: AbortSignal | undefined, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("تم إيقاف التوليد"));
      return;
    }
    const proc = spawn(FFMPEG(), args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    try {
      // Lower CPU priority (nice 10 on Linux, below-normal on Windows) so the site stays responsive.
      if (proc.pid) os.setPriority(proc.pid, 10);
    } catch {
      // ignore
    }
    let stderr = "";
    proc.stderr.on("data", (c: Buffer) => {
      stderr += c.toString();
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
    });
    const kill = () => proc.kill("SIGKILL");
    const timer = setTimeout(kill, timeoutMs);
    signal?.addEventListener("abort", kill, { once: true });
    proc.on("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`تعذر تشغيل ffmpeg: ${err.message}`));
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", kill);
      if (code === 0) resolve(stderr);
      else {
        console.error("ffmpeg failed:", stderr.slice(-800));
        reject(new Error(signal?.aborted ? "تم إيقاف التوليد" : "تعذر تركيب الفيديو (ffmpeg)"));
      }
    });
  });
}

async function detectSilences(wavPath: string, signal?: AbortSignal): Promise<Array<{ start: number; end: number }>> {
  try {
    const log = await runFfmpeg(
      ["-hide_banner", "-nostats", "-i", wavPath, "-af", "silencedetect=noise=-35dB:d=0.3", "-f", "null", "-"],
      signal,
      60_000
    );
    const out: Array<{ start: number; end: number }> = [];
    let start: number | null = null;
    for (const line of log.split("\n")) {
      const s = line.match(/silence_start:\s*(-?[\d.]+)/);
      if (s) start = Number(s[1]);
      const e = line.match(/silence_end:\s*([\d.]+)/);
      if (e && start !== null) {
        out.push({ start: Math.max(0, start), end: Number(e[1]) });
        start = null;
      }
    }
    return out;
  } catch (err) {
    if (signal?.aborted) throw err;
    return [];
  }
}

/**
 * Split total narration time across slides: proportional to each slide's narration length,
 * then snapped to the nearest real pause in the audio (the TTS leaves pauses between paragraphs).
 */
export function computeSlideDurations(
  narrations: string[],
  totalSec: number,
  silences: Array<{ start: number; end: number }>
): number[] {
  const n = narrations.length;
  if (n === 0) return [];
  const weights = narrations.map((t) => Math.max(20, t.replace(/\s+/g, "").length));
  const sum = weights.reduce((a, b) => a + b, 0);
  const minSlide = Math.min(2, totalSec / n / 2);
  const boundaries: number[] = [];
  let cum = 0;
  let prev = 0;
  const mids = silences.map((s) => ({ mid: (s.start + s.end) / 2, len: s.end - s.start }));
  for (let i = 0; i < n - 1; i++) {
    cum += weights[i];
    const expected = (totalSec * cum) / sum;
    const window = Math.max(1.5, (0.4 * totalSec) / n);
    let best = expected;
    let bestScore = Infinity;
    for (const m of mids) {
      const dist = Math.abs(m.mid - expected);
      if (dist > window || m.mid < prev + minSlide || m.mid > totalSec - minSlide * (n - 1 - i)) continue;
      const score = dist - Math.min(m.len, 1.5) * 0.8; // prefer longer pauses
      if (score < bestScore) {
        bestScore = score;
        best = m.mid;
      }
    }
    best = Math.min(Math.max(best, prev + minSlide), totalSec - minSlide * (n - 1 - i));
    boundaries.push(best);
    prev = best;
  }
  const durations: number[] = [];
  let last = 0;
  for (const b of boundaries) {
    durations.push(Math.max(0.5, b - last));
    last = b;
  }
  durations.push(Math.max(0.5, totalSec - last));
  return durations.map((d) => Math.round(d * 1000) / 1000);
}

export function cleanupWorkDir(workDir: string) {
  try {
    fs.rmSync(workDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

/** Remove temp folders left behind by a crash/restart mid-render (older than 1 hour). */
function removeStaleWorkDirs() {
  try {
    const dir = getMediaDir();
    for (const name of fs.readdirSync(dir)) {
      if (!name.startsWith(".tmp-video-")) continue;
      const full = path.join(dir, name);
      if (Date.now() - fs.statSync(full).mtimeMs > 60 * 60 * 1000) cleanupWorkDir(full);
    }
  } catch {
    // ignore
  }
}

export async function buildLessonVideo(input: {
  mediaId: string;
  lessonTitle: string;
  slides: Array<SlideContent & { narration: string }>;
  narrationWav: Buffer;
  signal?: AbortSignal;
  onStage?: (stage: "slides" | "compose") => void;
}): Promise<VideoBuildResult> {
  removeStaleWorkDirs();
  const safeId = input.mediaId.replace(/[^a-zA-Z0-9_-]/g, "");
  const workDir = path.join(getMediaDir(), `.tmp-video-${safeId}`);
  fs.mkdirSync(workDir, { recursive: true });
  try {
    const wavPath = path.join(workDir, "narration.wav");
    fs.writeFileSync(wavPath, input.narrationWav);
    const totalSec = wavDurationSec(input.narrationWav);
    if (!(totalSec > 1)) throw new Error("الصوت الناتج قصير جداً");

    const silences = await detectSilences(wavPath, input.signal);
    const durations = computeSlideDurations(
      input.slides.map((s) => s.narration),
      totalSec,
      silences
    );

    input.onStage?.("slides");
    const total = input.slides.length;
    const listLines: string[] = ["ffconcat version 1.0"];
    for (let i = 0; i < total; i++) {
      if (input.signal?.aborted) throw new Error("تم إيقاف التوليد");
      const png = renderSlidePng(input.lessonTitle, input.slides[i], i, total);
      const name = `slide-${String(i).padStart(2, "0")}.png`;
      fs.writeFileSync(path.join(workDir, name), png);
      listLines.push(`file '${name}'`, `duration ${durations[i].toFixed(3)}`);
      // Yield so the event loop keeps serving requests between slides
      await new Promise((r) => setImmediate(r));
    }
    // concat demuxer quirk: repeat the last file so its duration is honoured
    listLines.push(`file 'slide-${String(total - 1).padStart(2, "0")}.png'`);
    fs.writeFileSync(path.join(workDir, "slides.txt"), listLines.join("\n") + "\n");

    input.onStage?.("compose");
    const outPath = path.join(workDir, "video.mp4");
    await runFfmpeg(
      [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "concat", "-safe", "0", "-i", path.join(workDir, "slides.txt"),
        "-i", wavPath,
        "-map", "0:v", "-map", "1:a",
        "-vf", "scale=1280:720,format=yuv420p,fps=10",
        "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-crf", "28",
        "-c:a", "aac", "-b:a", "64k", "-ac", "1",
        "-threads", "2", "-shortest", "-movflags", "+faststart",
        outPath,
      ],
      input.signal,
      8 * 60_000
    );
    const bytes = fs.statSync(outPath).size;
    if (bytes < 1000) throw new Error("ملف الفيديو الناتج غير صالح");
    return { tempPath: outPath, workDir, bytes, durationSec: totalSec, slideDurations: durations };
  } catch (err) {
    cleanupWorkDir(workDir);
    throw err;
  }
}

/** Test-only stand-in for TTS: tone per paragraph with pauses between (24 kHz mono WAV). */
export function synthesizeMockNarration(paragraphs: string[]): Buffer {
  const rate = 24000;
  const parts: Int16Array[] = [];
  const pause = new Int16Array(Math.round(rate * 0.8));
  paragraphs.forEach((p, i) => {
    const sec = Math.min(12, Math.max(2, p.length / 16));
    const n = Math.round(rate * sec);
    const tone = new Int16Array(n);
    const freq = 260 + (i % 4) * 60;
    for (let k = 0; k < n; k++) tone[k] = Math.round(Math.sin((2 * Math.PI * freq * k) / rate) * 6000);
    parts.push(tone);
    if (i < paragraphs.length - 1) parts.push(pause);
  });
  const samples = parts.reduce((a, p) => a + p.length, 0);
  const pcm = Buffer.alloc(samples * 2);
  let off = 0;
  for (const p of parts) {
    for (let k = 0; k < p.length; k++, off += 2) pcm.writeInt16LE(p[k], off);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
