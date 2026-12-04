import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { LectureSegment } from "./lectures";

/** Longest video we accept (seconds). */
export const MAX_VIDEO_SEC = 2 * 60 * 60;

const ALLOWED_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "www.youtu.be"]);
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export interface ParsedYouTubeUrl {
  videoId: string;
  /** Rebuilt from the id only, so nothing else from the user's string is ever passed to a tool. */
  canonicalUrl: string;
}

/** Accepts only youtube.com / youtu.be links that point at one video. Returns null otherwise. */
export function parseYouTubeUrl(raw: string): ParsedYouTubeUrl | null {
  const input = String(raw || "").trim();
  if (!input || input.length > 300) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || (url.port && url.port !== "443" && url.port !== "80")) return null;
  const host = url.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) return null;

  let id = "";
  if (host.endsWith("youtu.be")) {
    id = url.pathname.split("/").filter(Boolean)[0] || "";
  } else {
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "watch") id = url.searchParams.get("v") || "";
    else if (["shorts", "live", "embed", "v"].includes(parts[0] || "")) id = parts[1] || "";
  }
  if (!VIDEO_ID_RE.test(id)) return null;
  return { videoId: id, canonicalUrl: `https://www.youtube.com/watch?v=${id}` };
}

export class YtError extends Error {
  /** "blocked": YouTube refuses this server; "unavailable": private/removed/age-gated; "toolong"; "nocaptions"; "other" */
  kind: "blocked" | "throttled" | "unavailable" | "toolong" | "nocaptions" | "missing-tool" | "other";
  constructor(kind: YtError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

function ytDlpPath(): string {
  const fromEnv = process.env.YTDLP_PATH?.trim();
  if (fromEnv) return fromEnv;
  for (const p of ["/opt/rafeeq-tools/yt-dlp", "/usr/local/bin/yt-dlp"]) {
    if (fs.existsSync(p)) return p;
  }
  return "yt-dlp";
}

function classifyYtError(stderr: string): YtError {
  const e = stderr.toLowerCase();
  if (e.includes("sign in to confirm") || e.includes("not a bot")) {
    return new YtError("blocked", "يوتيوب رفض الاتصال من السيرفر");
  }
  if (e.includes("http error 429") || e.includes("http error 403") || e.includes("too many requests")) {
    return new YtError("throttled", "يوتيوب بطّأ الطلبات من السيرفر");
  }
  if (/private video|unavailable|has been removed|removed by|terminated|members-only|confirm your age|not available|no longer available|live event|premieres in|copyright/.test(e)) {
    return new YtError("unavailable", "الفيديو ده خاص أو محذوف أو مش متاح");
  }
  return new YtError("other", "تعذر قراءة الفيديو من يوتيوب");
}

function runYtDlp(args: string[], opts: { cwd: string; timeoutMs: number; signal?: AbortSignal; maxStdout?: number }): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const base = ["--no-playlist", "--no-warnings", "--no-progress", "--socket-timeout", "20", "--retries", "2", "--js-runtimes", "node"];
    if (process.env.YTDLP_COOKIES) base.push("--cookies", process.env.YTDLP_COOKIES);
    if (process.env.YTDLP_PROXY) base.push("--proxy", process.env.YTDLP_PROXY);
    let proc;
    try {
      proc = spawn(ytDlpPath(), [...base, ...args], { cwd: opts.cwd, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    } catch (err) {
      reject(err);
      return;
    }
    let out = "";
    let err = "";
    const kill = () => proc.kill("SIGKILL");
    const timer = setTimeout(kill, opts.timeoutMs);
    opts.signal?.addEventListener("abort", kill, { once: true });
    proc.stdout.on("data", (c: Buffer) => {
      if (out.length < (opts.maxStdout ?? 200_000)) out += c.toString();
    });
    proc.stderr.on("data", (c: Buffer) => {
      if (err.length < 6000) err += c.toString();
    });
    proc.on("error", (e: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(e.code === "ENOENT" ? new YtError("missing-tool", "yt-dlp غير مثبت على السيرفر") : e);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", kill);
      resolve({ code: code ?? -1, stdout: out, stderr: err });
    });
  });
}

export function makeWorkDir(videoId: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), `rafeeq-yt-${videoId}-`));
}

export function removeWorkDir(dir: string) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

/** Title from the public oEmbed endpoint (works even when YouTube blocks yt-dlp). */
export async function fetchOEmbedTitle(canonicalUrl: string): Promise<string> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(canonicalUrl)}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return "";
    const j = (await res.json()) as { title?: string };
    return String(j.title || "").trim().slice(0, 200);
  } catch {
    return "";
  }
}

export interface VideoInfo {
  title: string;
  durationSec: number;
  /** Original spoken language when YouTube knows it (e.g. "en", "ar"). */
  language: string;
  /** Caption keys: uploaded subtitles, and automatic captions (including "xx-orig" for the original language). */
  manualLangs: string[];
  autoLangs: string[];
}

export async function fetchVideoInfo(canonicalUrl: string, dir: string, signal?: AbortSignal): Promise<VideoInfo> {
  const res = await runYtDlp(["--skip-download", "--dump-single-json", canonicalUrl], {
    cwd: dir,
    timeoutMs: 90_000,
    signal,
    maxStdout: 12_000_000,
  });
  if (res.code !== 0) throw classifyYtError(res.stderr);
  let j: {
    title?: string;
    duration?: number;
    language?: string | null;
    is_live?: boolean;
    subtitles?: Record<string, unknown>;
    automatic_captions?: Record<string, unknown>;
  };
  try {
    j = JSON.parse(res.stdout);
  } catch {
    throw new YtError("other", "تعذر قراءة بيانات الفيديو");
  }
  if (j.is_live) throw new YtError("unavailable", "البث المباشر مش مدعوم. استنى لما يخلص وجرب تاني.");
  const dur = Number(j.duration);
  return {
    title: String(j.title || "").trim().slice(0, 200),
    durationSec: Number.isFinite(dur) ? dur : 0,
    language: String(j.language || "").toLowerCase(),
    manualLangs: Object.keys(j.subtitles || {}),
    autoLangs: Object.keys(j.automatic_captions || {}).filter((k) => /^(ar|en)(-|$)/i.test(k)),
  };
}

interface Json3Event {
  tStartMs?: number;
  dDurationMs?: number;
  segs?: Array<{ utf8?: string }>;
}

/** Turn YouTube json3 captions into ~30-second paragraphs. */
export function parseJson3Captions(raw: string): LectureSegment[] {
  let data: { events?: Json3Event[] };
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  const lines: Array<{ start: number; text: string }> = [];
  for (const ev of data.events || []) {
    if (!ev.segs) continue;
    const text = ev.segs.map((s) => s.utf8 || "").join("").replace(/\s+/g, " ").trim();
    if (!text) continue;
    lines.push({ start: (ev.tStartMs || 0) / 1000, text });
  }
  const out: LectureSegment[] = [];
  let cur: { start: number; parts: string[] } | null = null;
  let lastText = "";
  for (const line of lines) {
    if (line.text === lastText) continue;
    lastText = line.text;
    if (!cur) cur = { start: line.start, parts: [] };
    else if (line.start - cur.start >= 30) {
      out.push({ start: cur.start, text: cur.parts.join(" ") });
      cur = { start: line.start, parts: [] };
    }
    cur.parts.push(line.text);
  }
  if (cur && cur.parts.length > 0) out.push({ start: cur.start, text: cur.parts.join(" ") });
  return out;
}

const baseLang = (k: string) => k.toLowerCase().split("-")[0];

interface CaptionCandidate {
  lang: string;
  auto: boolean;
}

/**
 * Candidate caption tracks, best first: the video's original language (Arabic or English) before a
 * translation, uploaded subtitles before auto-generated ones, Arabic before English when the language is unknown.
 */
export function captionCandidates(info: Pick<VideoInfo, "language" | "manualLangs" | "autoLangs">): CaptionCandidate[] {
  const wanted = new Set(["ar", "en"]);
  const origFromAuto = info.autoLangs.find((k) => /-orig$/i.test(k));
  const orig = baseLang(info.language || origFromAuto || "");
  const langs = wanted.has(orig) ? [orig, ...["ar", "en"].filter((l) => l !== orig)] : ["ar", "en"];
  const out: CaptionCandidate[] = [];
  const push = (c: CaptionCandidate) => {
    if (!out.some((o) => o.lang === c.lang && o.auto === c.auto)) out.push(c);
  };
  const manual = (l: string) => info.manualLangs.filter((k) => baseLang(k) === l).sort((a, b) => a.length - b.length);
  const autos = (l: string) =>
    info.autoLangs.filter((k) => baseLang(k) === l).sort((a, b) => Number(/-orig$/i.test(b)) - Number(/-orig$/i.test(a)) || a.length - b.length);
  // Uploaded subtitles first (original language, then the other of ar/en), then auto-generated captions.
  // Auto captions in any other language are machine translations of the speech, so only the original is used.
  for (const l of langs) for (const k of manual(l)) push({ lang: k, auto: false });
  const autoLangsToUse = orig ? (wanted.has(orig) ? [orig] : []) : ["ar", "en"];
  for (const l of autoLangsToUse) for (const k of autos(l)) push({ lang: k, auto: true });
  return out.slice(0, 4);
}

/**
 * Download the best available caption track (see captionCandidates).
 * Throws YtError("nocaptions") when the video has none in Arabic or English.
 */
export async function fetchCaptions(
  canonicalUrl: string,
  dir: string,
  info: Pick<VideoInfo, "language" | "manualLangs" | "autoLangs">,
  signal?: AbortSignal
): Promise<{ segments: LectureSegment[]; lang: string; auto: boolean }> {
  let lastThrottle: YtError | null = null;
  for (const [n, cand] of captionCandidates(info).entries()) {
    const sub = path.join(dir, `cap${n}`);
    fs.mkdirSync(sub, { recursive: true });
    const res = await runYtDlp(
      [
        "--skip-download",
        cand.auto ? "--write-auto-subs" : "--write-subs",
        "--sub-langs",
        cand.lang,
        "--sub-format",
        "json3",
        "-o",
        "cap.%(ext)s",
        canonicalUrl,
      ],
      { cwd: sub, timeoutMs: 90_000, signal }
    );
    const file = fs.readdirSync(sub).find((f) => f.endsWith(".json3"));
    if (!file) {
      if (res.code !== 0) {
        const err = classifyYtError(res.stderr);
        if (err.kind === "blocked" || err.kind === "unavailable") throw err;
        if (err.kind === "throttled" && n === 0) lastThrottle = err;
      }
      continue;
    }
    const segments = parseJson3Captions(fs.readFileSync(path.join(sub, file), "utf8"));
    if (segments.length > 0) return { segments, lang: cand.lang, auto: cand.auto };
  }
  if (lastThrottle) throw lastThrottle;
  throw new YtError("nocaptions", "الفيديو ده مفيهوش ترجمة (captions) بالعربي أو الإنجليزي");
}

/** Download the audio track only (capped size) into dir and return its path. */
export async function downloadAudio(canonicalUrl: string, dir: string, signal?: AbortSignal): Promise<string> {
  const res = await runYtDlp(
    [
      "-f",
      "bestaudio[abr<=130]/bestaudio/worst",
      "--max-filesize",
      "400M",
      "--match-filters",
      `duration<=${MAX_VIDEO_SEC}`,
      "-o",
      "audio.%(ext)s",
      canonicalUrl,
    ],
    { cwd: dir, timeoutMs: 25 * 60_000, signal }
  );
  const file = fs.readdirSync(dir).find((f) => f.startsWith("audio.") && !f.endsWith(".part"));
  if (res.code !== 0 || !file) {
    if (/does not pass filter|longer than/i.test(res.stderr + res.stdout)) {
      throw new YtError("toolong", "الفيديو أطول من الحد المسموح (ساعتين)");
    }
    throw classifyYtError(res.stderr);
  }
  return path.join(dir, file);
}
