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
  /** Measured length of each slide's narration clip (ffprobe). */
  clipDurations: number[];
  /** How long each slide is on screen (= clip + pad, rounded up to the 10 fps frame grid). */
  slideDurations: number[];
}

/** Silence kept after each narration clip, so slides don't change on the last syllable. */
const SLIDE_PAD_SEC = 0.4;
const FPS = 10;

const FFMPEG = () => process.env.FFMPEG_PATH || "ffmpeg";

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

/** Exact duration of an audio file in seconds, measured with ffprobe. */
function probeDurationSec(file: string, signal?: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("تم إيقاف التوليد"));
      return;
    }
    const proc = spawn(
      process.env.FFPROBE_PATH || (process.env.FFMPEG_PATH ? process.env.FFMPEG_PATH.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1") : "ffprobe"),
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file],
      { stdio: ["ignore", "pipe", "ignore"], windowsHide: true }
    );
    let out = "";
    proc.stdout.on("data", (c: Buffer) => (out += c.toString()));
    const timer = setTimeout(() => proc.kill("SIGKILL"), 30_000);
    proc.on("error", () => {
      clearTimeout(timer);
      reject(new Error("تعذر قياس مدة الصوت (ffprobe)"));
    });
    proc.on("close", () => {
      clearTimeout(timer);
      const v = Number(out.trim());
      if (Number.isFinite(v) && v > 0) resolve(v);
      else reject(new Error("تعذر قياس مدة الصوت (ffprobe)"));
    });
  });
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
  /** One narration WAV per slide, same order as slides. */
  clipWavs: Buffer[];
  signal?: AbortSignal;
  onStage?: (stage: "slides" | "compose") => void;
}): Promise<VideoBuildResult> {
  if (input.clipWavs.length !== input.slides.length || input.slides.length === 0) {
    throw new Error("عدد المقاطع الصوتية لا يطابق عدد الشرائح");
  }
  removeStaleWorkDirs();
  const safeId = input.mediaId.replace(/[^a-zA-Z0-9_-]/g, "");
  const workDir = path.join(getMediaDir(), `.tmp-video-${safeId}`);
  fs.mkdirSync(workDir, { recursive: true });
  try {
    const total = input.slides.length;
    const idx = (i: number) => String(i).padStart(2, "0");

    // 1) Measure each clip exactly; each slide stays on screen for clip + pad (on the frame grid)
    const clipDurations: number[] = [];
    const slideDurations: number[] = [];
    for (let i = 0; i < total; i++) {
      const clipPath = path.join(workDir, `clip-${idx(i)}.wav`);
      fs.writeFileSync(clipPath, input.clipWavs[i]);
      const d = await probeDurationSec(clipPath, input.signal);
      clipDurations.push(d);
      slideDurations.push(Math.ceil((d + SLIDE_PAD_SEC) * FPS - 1e-9) / FPS);
    }

    // 2) Pad every clip with silence to exactly its slide length, then join them in order
    const audioList: string[] = [];
    for (let i = 0; i < total; i++) {
      await runFfmpeg(
        [
          "-hide_banner", "-loglevel", "error", "-y",
          "-i", path.join(workDir, `clip-${idx(i)}.wav`),
          "-af", `aresample=24000,apad=whole_dur=${slideDurations[i].toFixed(3)}`,
          "-ac", "1", "-c:a", "pcm_s16le",
          path.join(workDir, `pad-${idx(i)}.wav`),
        ],
        input.signal,
        60_000
      );
      audioList.push(`file 'pad-${idx(i)}.wav'`);
    }
    fs.writeFileSync(path.join(workDir, "audio.txt"), audioList.join("\n") + "\n");
    const joinedPath = path.join(workDir, "narration.wav");
    await runFfmpeg(
      [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "concat", "-safe", "0", "-i", path.join(workDir, "audio.txt"),
        "-c:a", "pcm_s16le", joinedPath,
      ],
      input.signal,
      60_000
    );
    const totalSec = slideDurations.reduce((a, b) => a + b, 0);

    // 3) Slides, each shown for exactly its slide duration
    input.onStage?.("slides");
    const listLines: string[] = ["ffconcat version 1.0"];
    for (let i = 0; i < total; i++) {
      if (input.signal?.aborted) throw new Error("تم إيقاف التوليد");
      const png = renderSlidePng(input.lessonTitle, input.slides[i], i, total);
      const name = `slide-${idx(i)}.png`;
      fs.writeFileSync(path.join(workDir, name), png);
      listLines.push(`file '${name}'`, `duration ${slideDurations[i].toFixed(3)}`);
      await new Promise((r) => setImmediate(r));
    }
    // concat demuxer quirk: repeat the last file so its duration is honoured
    listLines.push(`file 'slide-${idx(total - 1)}.png'`);
    fs.writeFileSync(path.join(workDir, "slides.txt"), listLines.join("\n") + "\n");

    input.onStage?.("compose");
    const outPath = path.join(workDir, "video.mp4");
    await runFfmpeg(
      [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "concat", "-safe", "0", "-i", path.join(workDir, "slides.txt"),
        "-i", joinedPath,
        "-map", "0:v", "-map", "1:a",
        "-vf", `scale=1280:720,format=yuv420p,fps=${FPS}`,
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
    return { tempPath: outPath, workDir, bytes, durationSec: totalSec, clipDurations, slideDurations };
  } catch (err) {
    cleanupWorkDir(workDir);
    throw err;
  }
}

/** Test-only stand-in for one slide's TTS: a tone whose length depends on the text (24 kHz mono WAV). */
export function synthesizeMockClip(text: string, index: number): Buffer {
  const rate = 24000;
  const sec = Math.min(14, Math.max(1.7, text.length / 11)) + (index % 3) * 0.37;
  const n = Math.round(rate * sec);
  const pcm = Buffer.alloc(n * 2);
  const freq = 260 + (index % 5) * 70;
  for (let k = 0; k < n; k++) pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * k) / rate) * 6000), k * 2);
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
