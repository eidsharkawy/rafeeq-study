import { concatAndMasterMp3Clips } from "./media-storage";
import { splitTextForOpenAiTts } from "./openai-tts-core";

/**
 * VoiceTut-TTS (Tier 0, Arabic only): a self-hosted Egyptian-Arabic TTS
 * server (see tools/voicetut-server) reached over HTTP, e.g. through a
 * Cloudflare Tunnel from the laptop / Colab GPU box to Contabo.
 *
 * Configured purely by env: VOICETUT_TTS_URL (+ optional VOICETUT_TTS_TOKEN).
 * When the URL is absent every entry point returns null immediately and the
 * existing OpenAI -> ElevenLabs -> Gemini -> Edge chain runs untouched.
 * Any failure (network, timeout, non-2xx, bad payload) also returns null
 * and arms a 60s cooldown in globalThis so a dead tunnel never adds latency
 * to more than one request per minute.
 */

export const DEFAULT_VOICETUT_VOICE_AR = "Ahmed";
export const DEFAULT_VOICETUT_VOICE_TEACHER = "Ahmed";
export const DEFAULT_VOICETUT_VOICE_STUDENT = "Yara";

export const VOICETUT_COOLDOWN_MS = 60_000;
export const VOICETUT_HEALTH_TIMEOUT_MS = 2_500;
const VOICETUT_HEALTH_CACHE_MS = 30_000;
const VOICETUT_MIN_AUDIO_BYTES = 400;
/** Bound each HTTP request; the server itself splits into sentences. */
const VOICETUT_MAX_SEGMENT_CHARS = 1100;

export type VoiceTutVoiceRole = "ar" | "teacher" | "student";

interface VoiceTutState {
  cooldownUntil: number;
  healthOkUntil: number;
  lastError: { detail: string; at: string } | null;
}

declare global {
  var __rafeeqVoiceTutTts: VoiceTutState | undefined;
}

function getState(): VoiceTutState {
  if (!globalThis.__rafeeqVoiceTutTts) {
    globalThis.__rafeeqVoiceTutTts = { cooldownUntil: 0, healthOkUntil: 0, lastError: null };
  }
  return globalThis.__rafeeqVoiceTutTts;
}

/** Test hook: forget cooldown / health cache / last error. */
export function resetVoiceTutStateForTests(): void {
  globalThis.__rafeeqVoiceTutTts = undefined;
}

/** Normalized base URL (no trailing slash), or null when not configured / invalid. */
export function getVoiceTutUrl(): string | null {
  const raw = (process.env.VOICETUT_TTS_URL || "").trim().replace(/\/+$/, "");
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return raw;
  } catch {
    return null;
  }
}

export function hasVoiceTutConfig(): boolean {
  return getVoiceTutUrl() !== null;
}

export function getVoiceTutVoice(role: VoiceTutVoiceRole): string {
  switch (role) {
    case "teacher":
      return (process.env.VOICETUT_VOICE_TEACHER || "").trim() || DEFAULT_VOICETUT_VOICE_TEACHER;
    case "student":
      return (process.env.VOICETUT_VOICE_STUDENT || "").trim() || DEFAULT_VOICETUT_VOICE_STUDENT;
    case "ar":
    default:
      return (process.env.VOICETUT_VOICE_AR || "").trim() || DEFAULT_VOICETUT_VOICE_AR;
  }
}

/** Cache/hash signature; deliberately excludes URL and token. */
export function getVoiceTutConfigSignature(): string {
  return `voicetut-v1:${getVoiceTutVoice("ar")}`;
}

export interface VoiceTutLastError {
  detail: string;
  at: string;
  reasonAr: string;
}

export function getVoiceTutLastError(): VoiceTutLastError | null {
  const last = getState().lastError;
  if (!last) return null;
  return {
    detail: last.detail,
    at: last.at,
    reasonAr: "صوت VoiceTut المحلي مش متاح دلوقتي، هنحاول تاني تلقائياً",
  };
}

function authHeaders(): Record<string, string> {
  const token = (process.env.VOICETUT_TTS_TOKEN || "").trim();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function armCooldown(detail: string): null {
  const state = getState();
  state.cooldownUntil = Date.now() + VOICETUT_COOLDOWN_MS;
  state.healthOkUntil = 0;
  state.lastError = { detail: detail.slice(0, 300), at: new Date().toISOString() };
  console.error(`[voicetut-tts] ${detail.slice(0, 200)} (cooldown ${VOICETUT_COOLDOWN_MS / 1000}s)`);
  return null;
}

/**
 * Quick GET /health (2.5s) before generating, cached for 30s on success.
 * A failed health check arms the same 60s cooldown as a failed synthesis.
 */
async function ensureVoiceTutHealthy(baseUrl: string): Promise<boolean> {
  const state = getState();
  if (state.healthOkUntil > Date.now()) return true;
  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: "GET",
      headers: authHeaders(),
      signal: AbortSignal.timeout(VOICETUT_HEALTH_TIMEOUT_MS),
    });
    if (!res.ok) {
      armCooldown(`health check failed (${res.status})`);
      return false;
    }
    // Drain the body so the connection can be reused.
    await res.arrayBuffer().catch(() => undefined);
    state.healthOkUntil = Date.now() + VOICETUT_HEALTH_CACHE_MS;
    return true;
  } catch (err) {
    armCooldown(`health check error: ${err instanceof Error ? err.message : "network error"}`);
    return false;
  }
}

/**
 * Synthesize one Arabic clip via the VoiceTut server.
 * Returns null (never throws) when unconfigured, cooling down, or on any
 * failure/timeout/5xx, so callers fall through to the next TTS tier.
 */
export async function synthesizeWithVoiceTut(opts: {
  text: string;
  speaker?: string;
  speed?: number;
  timeoutMs?: number;
}): Promise<{ buffer: Buffer; speaker: string } | null> {
  const baseUrl = getVoiceTutUrl();
  if (!baseUrl) return null;

  const cleanText = String(opts.text || "").trim();
  if (!cleanText) return null;

  const state = getState();
  if (state.cooldownUntil > Date.now()) return null;

  if (!(await ensureVoiceTutHealthy(baseUrl))) return null;
  // The health check itself may have taken time; re-check cooldown in case a
  // parallel request failed meanwhile.
  if (state.cooldownUntil > Date.now()) return null;

  const speaker = (opts.speaker || "").trim() || getVoiceTutVoice("ar");
  const speed = Math.min(2, Math.max(0.5, opts.speed ?? 1));
  const timeoutMs = opts.timeoutMs ?? 60_000;

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/v1/tts`, {
      method: "POST",
      headers: {
        ...authHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: cleanText, speaker, speed, format: "mp3" }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    return armCooldown(
      `request error: ${err instanceof Error ? err.message : "network error"}`
    );
  }

  if (!res.ok) {
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 300);
    } catch {
      detail = "";
    }
    return armCooldown(`request failed (${res.status}): ${detail}`);
  }

  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  if (
    contentType &&
    !contentType.includes("audio/mpeg") &&
    !contentType.includes("audio/mp3")
  ) {
    return armCooldown(`unexpected content-type: ${contentType.slice(0, 80)}`);
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    return armCooldown(
      `response read error: ${err instanceof Error ? err.message : "network error"}`
    );
  }
  if (buffer.length < VOICETUT_MIN_AUDIO_BYTES) {
    return armCooldown(`audio too small (${buffer.length} bytes)`);
  }

  state.lastError = null;
  return { buffer, speaker };
}

export interface VoiceTutSpeechBlock {
  text: string;
  speaker?: string;
  role?: VoiceTutVoiceRole;
  speed?: number;
  pauseAfterMs?: number;
}

/**
 * Synthesize blocks strictly sequentially (concurrency = 1: one GPU behind
 * the server) and master/stitch them into a single MP3. Returns null on the
 * first failed segment so the caller can fall back as a whole.
 */
export async function synthesizeBlocksWithVoiceTut(
  blocks: VoiceTutSpeechBlock[],
  opts?: { timeoutMs?: number }
): Promise<{ buffer: Buffer; speaker: string } | null> {
  if (!hasVoiceTutConfig() || blocks.length === 0) return null;

  const segments: Array<{
    text: string;
    speaker: string;
    speed?: number;
    pauseAfterMs: number;
  }> = [];
  for (const block of blocks) {
    const speaker = (block.speaker || "").trim() || getVoiceTutVoice(block.role || "ar");
    const parts = splitTextForOpenAiTts(block.text, VOICETUT_MAX_SEGMENT_CHARS);
    for (let i = 0; i < parts.length; i++) {
      segments.push({
        text: parts[i],
        speaker,
        speed: block.speed,
        pauseAfterMs: i === parts.length - 1 ? block.pauseAfterMs ?? 0 : 120,
      });
    }
  }
  if (segments.length === 0) return null;

  const clips: Array<{ buffer: Buffer; pauseAfterMs: number }> = [];
  for (const segment of segments) {
    const res = await synthesizeWithVoiceTut({
      text: segment.text,
      speaker: segment.speaker,
      speed: segment.speed,
      timeoutMs: opts?.timeoutMs ?? 120_000,
    });
    if (!res) return null;
    clips.push({ buffer: res.buffer, pauseAfterMs: segment.pauseAfterMs });
  }

  try {
    const buffer = await concatAndMasterMp3Clips(clips);
    if (buffer.length < VOICETUT_MIN_AUDIO_BYTES) return null;
    return { buffer, speaker: segments[0].speaker };
  } catch (err) {
    console.error(
      `[voicetut-tts] concat/master failed: ${err instanceof Error ? err.message : String(err)}`
    );
    return null;
  }
}
