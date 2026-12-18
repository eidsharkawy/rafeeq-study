import { concatAndMasterMp3Clips } from "./media-storage";
import { splitTextForOpenAiTts } from "./openai-tts-core";

/**
 * Phonon Arabic TTS (Tier 0, Arabic only): gradium/phonon-40m-ar running
 * as a local service on the same Contabo server (systemd `phonon-tts`,
 * 127.0.0.1:8899). Adopted 2026-12-12 as Rafiq's primary natural voice,
 * replacing VoiceTut. License: CC BY-NC 4.0 (non-commercial only) —
 * fine while Rafiq is a free family app; revisit if it ever monetizes.
 *
 * PHONON_TTS_URL overrides the endpoint; set it to "off" to disable.
 * POLICY (2026-12-17 audit): Arabic voice is Phonon ONLY. Any failure
 * returns null and arms a 60s cooldown; callers must surface a
 * pending/retry state — they must NEVER fall back to OpenAI, ElevenLabs,
 * Gemini, Edge, or browser robot voices for Arabic. The only exception
 * anywhere in the app is actual English pronunciation.
 */

export const PHONON_MODEL_LABEL = "phonon-40m-ar";
const DEFAULT_PHONON_URL = "http://127.0.0.1:8899";
export const PHONON_COOLDOWN_MS = 60_000;
export const PHONON_HEALTH_TIMEOUT_MS = 2_500;
const PHONON_HEALTH_CACHE_MS = 30_000;
const PHONON_MIN_AUDIO_BYTES = 400;
const PHONON_MAX_SEGMENT_CHARS = 1100;

interface PhononState {
  cooldownUntil: number;
  healthOkUntil: number;
  lastError: { detail: string; at: string } | null;
}

declare global {
  var __rafeeqPhononTts: PhononState | undefined;
}

function getState(): PhononState {
  if (!globalThis.__rafeeqPhononTts) {
    globalThis.__rafeeqPhononTts = { cooldownUntil: 0, healthOkUntil: 0, lastError: null };
  }
  return globalThis.__rafeeqPhononTts;
}

/** Test hook: forget cooldown / health cache / last error. */
export function resetPhononStateForTests(): void {
  globalThis.__rafeeqPhononTts = undefined;
}

/** Base URL (no trailing slash), or null when disabled / invalid. */
export function getPhononUrl(): string | null {
  const raw = (process.env.PHONON_TTS_URL || DEFAULT_PHONON_URL).trim().replace(/\/+$/, "");
  if (!raw || raw.toLowerCase() === "off") return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return raw;
  } catch {
    return null;
  }
}

export function hasPhononConfig(): boolean {
  return getPhononUrl() !== null;
}

/** Cache/hash signature. */
export function getPhononConfigSignature(): string {
  return `phonon-v1:${PHONON_MODEL_LABEL}`;
}

export interface PhononLastError {
  detail: string;
  at: string;
  reasonAr: string;
}

export function getPhononLastError(): PhononLastError | null {
  const last = getState().lastError;
  if (!last) return null;
  return {
    detail: last.detail,
    at: last.at,
    reasonAr: "الصوت الطبيعي المحلي (فونون) مش متاح دلوقتي، هنحاول تاني تلقائياً",
  };
}

function armCooldown(detail: string): null {
  const state = getState();
  state.cooldownUntil = Date.now() + PHONON_COOLDOWN_MS;
  state.healthOkUntil = 0;
  state.lastError = { detail: detail.slice(0, 300), at: new Date().toISOString() };
  console.error(`[phonon-tts] ${detail.slice(0, 200)} (cooldown ${PHONON_COOLDOWN_MS / 1000}s)`);
  return null;
}

async function ensurePhononHealthy(baseUrl: string): Promise<boolean> {
  const state = getState();
  if (state.healthOkUntil > Date.now()) return true;
  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: "GET",
      signal: AbortSignal.timeout(PHONON_HEALTH_TIMEOUT_MS),
    });
    if (!res.ok) {
      armCooldown(`health check failed (${res.status})`);
      return false;
    }
    await res.arrayBuffer().catch(() => undefined);
    state.healthOkUntil = Date.now() + PHONON_HEALTH_CACHE_MS;
    return true;
  } catch (err) {
    armCooldown(`health check error: ${err instanceof Error ? err.message : "network error"}`);
    return false;
  }
}

/**
 * Synthesize one Arabic clip via the local Phonon service.
 * Returns null (never throws) when disabled, cooling down, or on any
 * failure, so callers fall through to the next TTS tier.
 */
export async function synthesizeWithPhonon(opts: {
  text: string;
  timeoutMs?: number;
}): Promise<{ buffer: Buffer; model: string } | null> {
  const baseUrl = getPhononUrl();
  if (!baseUrl) return null;

  const cleanText = String(opts.text || "").trim();
  if (!cleanText) return null;

  const state = getState();
  if (state.cooldownUntil > Date.now()) return null;
  if (!(await ensurePhononHealthy(baseUrl))) return null;
  if (state.cooldownUntil > Date.now()) return null;

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/v1/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: cleanText, format: "mp3" }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
    });
  } catch (err) {
    return armCooldown(`request error: ${err instanceof Error ? err.message : "network error"}`);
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
  if (contentType && !contentType.includes("audio/mpeg") && !contentType.includes("audio/mp3")) {
    return armCooldown(`unexpected content-type: ${contentType.slice(0, 80)}`);
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    return armCooldown(`response read error: ${err instanceof Error ? err.message : "network error"}`);
  }
  if (buffer.length < PHONON_MIN_AUDIO_BYTES) {
    return armCooldown(`audio too small (${buffer.length} bytes)`);
  }

  state.lastError = null;
  return { buffer, model: PHONON_MODEL_LABEL };
}

export interface PhononSpeechBlock {
  text: string;
  pauseAfterMs?: number;
}

/**
 * Synthesize blocks sequentially (the local service serializes anyway)
 * and master/stitch them into a single MP3. Null on first failure.
 */
export async function synthesizeBlocksWithPhonon(
  blocks: PhononSpeechBlock[],
  opts?: { timeoutMs?: number }
): Promise<{ buffer: Buffer; model: string } | null> {
  if (!hasPhononConfig() || blocks.length === 0) return null;

  const segments: Array<{ text: string; pauseAfterMs: number }> = [];
  for (const block of blocks) {
    const parts = splitTextForOpenAiTts(block.text, PHONON_MAX_SEGMENT_CHARS);
    for (let i = 0; i < parts.length; i++) {
      segments.push({
        text: parts[i],
        pauseAfterMs: i === parts.length - 1 ? block.pauseAfterMs ?? 0 : 120,
      });
    }
  }
  if (segments.length === 0) return null;

  const clips: Array<{ buffer: Buffer; pauseAfterMs: number }> = [];
  for (const segment of segments) {
    const res = await synthesizeWithPhonon({
      text: segment.text,
      timeoutMs: opts?.timeoutMs ?? 180_000,
    });
    if (!res) return null;
    clips.push({ buffer: res.buffer, pauseAfterMs: segment.pauseAfterMs });
  }

  try {
    const buffer = await concatAndMasterMp3Clips(clips);
    if (buffer.length < PHONON_MIN_AUDIO_BYTES) return null;
    return { buffer, model: PHONON_MODEL_LABEL };
  } catch (err) {
    console.error(
      `[phonon-tts] concat/master failed: ${err instanceof Error ? err.message : String(err)}`
    );
    return null;
  }
}
