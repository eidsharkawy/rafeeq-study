import crypto from "node:crypto";
import { concatAndMasterMp3Clips } from "./media-storage";
import {
  DEFAULT_OPENAI_TTS_MODEL,
  DEFAULT_OPENAI_VOICE_AR,
  DEFAULT_OPENAI_VOICE_EN_GB,
  DEFAULT_OPENAI_VOICE_EN_US,
  DEFAULT_OPENAI_VOICE_STUDENT,
  DEFAULT_OPENAI_VOICE_TEACHER,
  FALLBACK_OPENAI_TTS_MODEL,
  OPENAI_TTS_MAX_CHUNK_CHARS,
  classifyOpenAiTtsError,
  instructionsForOpenAiRole,
  openAiTtsFallbackReason,
  splitTextForOpenAiTts,
  type OpenAiTtsErrorKind,
  type OpenAiVoiceRole,
} from "./openai-tts-core";

export {
  DEFAULT_OPENAI_TTS_MODEL,
  DEFAULT_OPENAI_VOICE_AR,
  DEFAULT_OPENAI_VOICE_EN_GB,
  DEFAULT_OPENAI_VOICE_EN_US,
  DEFAULT_OPENAI_VOICE_STUDENT,
  DEFAULT_OPENAI_VOICE_TEACHER,
  FALLBACK_OPENAI_TTS_MODEL,
  OPENAI_TTS_MAX_CHUNK_CHARS,
  classifyOpenAiTtsError,
  instructionsForOpenAiRole,
  openAiTtsFallbackReason,
  splitTextForOpenAiTts,
  type OpenAiTtsErrorKind,
  type OpenAiVoiceRole,
};

interface OpenAiTtsState {
  keyCursor: number;
  cooldowns: Map<string, number>;
  lastError: { kind: OpenAiTtsErrorKind; detail: string; at: string } | null;
}

declare global {
  var __rafeeqOpenAiTts: OpenAiTtsState | undefined;
}

function getState(): OpenAiTtsState {
  if (!globalThis.__rafeeqOpenAiTts) {
    globalThis.__rafeeqOpenAiTts = { keyCursor: 0, cooldowns: new Map(), lastError: null };
  }
  return globalThis.__rafeeqOpenAiTts;
}

function keyTag(apiKey: string): string {
  return crypto.createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
}

/** Parse OPENAI_API_KEYS / OPENAI_API_KEY from env, stripping quotes and duplicates. */
export function getOpenAiApiKeys(): string[] {
  const combined = [
    process.env.OPENAI_API_KEYS || "",
    process.env.OPENAI_API_KEY || "",
  ]
    .filter(Boolean)
    .join(",");

  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of combined.split(/[,;\n\r]+/)) {
    const clean = part.trim().replace(/^["']+|["']+$/g, "").trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function hasOpenAiTtsKeys(): boolean {
  return getOpenAiApiKeys().length > 0;
}

export function getOpenAiTtsModel(): string {
  return (process.env.OPENAI_TTS_MODEL || "").trim() || DEFAULT_OPENAI_TTS_MODEL;
}

export function getOpenAiVoice(role: OpenAiVoiceRole): string {
  switch (role) {
    case "teacher":
      return (process.env.OPENAI_TTS_VOICE_TEACHER || "").trim() || DEFAULT_OPENAI_VOICE_TEACHER;
    case "student":
      return (process.env.OPENAI_TTS_VOICE_STUDENT || "").trim() || DEFAULT_OPENAI_VOICE_STUDENT;
    case "en-US":
      return (process.env.OPENAI_TTS_VOICE_EN_US || "").trim() || DEFAULT_OPENAI_VOICE_EN_US;
    case "en-GB":
      return (process.env.OPENAI_TTS_VOICE_EN_GB || "").trim() || DEFAULT_OPENAI_VOICE_EN_GB;
    case "ar":
    default:
      return (process.env.OPENAI_TTS_VOICE_AR || "").trim() || DEFAULT_OPENAI_VOICE_AR;
  }
}

export function getOpenAiTtsConfigSignature(): string {
  return `${getOpenAiTtsModel()}:${getOpenAiVoice("ar")}`;
}

export interface OpenAiTtsLastError {
  kind: OpenAiTtsErrorKind;
  detail: string;
  at: string;
  reasonAr: string;
}

export function getOpenAiTtsLastError(): OpenAiTtsLastError | null {
  const last = getState().lastError;
  if (!last) return null;
  return {
    kind: last.kind,
    detail: last.detail,
    at: last.at,
    reasonAr: openAiTtsFallbackReason(last.kind),
  };
}

async function callOpenAiSpeechOnce(params: {
  apiKey: string;
  model: string;
  voice: string;
  input: string;
  instructions?: string;
  slow?: boolean;
  timeoutMs: number;
}): Promise<
  | { ok: true; buffer: Buffer }
  | { ok: false; kind: OpenAiTtsErrorKind; status: number; detail: string }
> {
  const body = JSON.stringify({
    model: params.model,
    voice: params.voice,
    input: params.input,
    response_format: "mp3",
    speed: params.slow ? 0.8 : 1.0,
    ...(params.model === "gpt-4o-mini-tts" && params.instructions
      ? { instructions: params.instructions }
      : {}),
  });

  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        "Content-Type": "application/json",
      },
      body,
      signal: AbortSignal.timeout(params.timeoutMs),
    });
  } catch (err) {
    return {
      ok: false,
      kind: "other",
      status: 0,
      detail: err instanceof Error ? err.message : "network error",
    };
  }

  if (res.ok) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length >= 400) {
      return { ok: true, buffer: buf };
    }
    return { ok: false, kind: "other", status: res.status, detail: "audio too small" };
  }

  let detail = "";
  try {
    detail = (await res.text()).slice(0, 300);
  } catch {
    detail = "";
  }
  return {
    ok: false,
    kind: classifyOpenAiTtsError(res.status, detail),
    status: res.status,
    detail,
  };
}

/** Synthesize one speech clip with OpenAI TTS (with key rotation and `tts-1` model fallback). */
export async function synthesizeWithOpenAiTts(opts: {
  text: string;
  role?: OpenAiVoiceRole;
  voice?: string;
  model?: string;
  instructions?: string;
  slow?: boolean;
  timeoutMs?: number;
}): Promise<{ buffer: Buffer; model: string; voice: string } | null> {
  const keys = getOpenAiApiKeys();
  if (keys.length === 0) return null;

  const cleanText = String(opts.text || "").trim();
  if (!cleanText) return null;

  const role: OpenAiVoiceRole = opts.role || "ar";
  const voice = (opts.voice || "").trim() || getOpenAiVoice(role);
  const primaryModel = (opts.model || "").trim() || getOpenAiTtsModel();
  const modelList =
    primaryModel === FALLBACK_OPENAI_TTS_MODEL
      ? [primaryModel]
      : [primaryModel, FALLBACK_OPENAI_TTS_MODEL];
  const instructions =
    opts.instructions !== undefined
      ? opts.instructions
      : instructionsForOpenAiRole(role, opts.slow);
  const timeoutMs = opts.timeoutMs ?? 30_000;

  const state = getState();
  const now = Date.now();
  const startIdx = state.keyCursor % keys.length;

  for (let offset = 0; offset < keys.length; offset++) {
    const keyIdx = (startIdx + offset) % keys.length;
    const apiKey = keys[keyIdx];
    const tag = keyTag(apiKey);
    const coolUntil = state.cooldowns.get(tag) || 0;
    if (coolUntil > now) continue;

    let rotateKey = false;
    for (const model of modelList) {
      const res = await callOpenAiSpeechOnce({
        apiKey,
        model,
        voice,
        input: cleanText,
        instructions: model === "gpt-4o-mini-tts" ? instructions : undefined,
        slow: opts.slow,
        timeoutMs,
      });

      if (res.ok) {
        state.lastError = null;
        state.keyCursor = (keyIdx + 1) % keys.length;
        return { buffer: res.buffer, model, voice };
      }

      state.lastError = {
        kind: res.kind,
        detail: res.detail.slice(0, 300),
        at: new Date().toISOString(),
      };
      console.error(`[openai-tts] ${res.kind} (${res.status}): ${res.detail.slice(0, 200)}`);

      if (res.kind === "quota" || res.kind === "unauthorized") {
        state.cooldowns.set(tag, Date.now() + 10 * 60 * 1000);
        rotateKey = true;
        break;
      }

      if (res.kind === "rate_limit") {
        state.cooldowns.set(tag, Date.now() + 45 * 1000);
        rotateKey = true;
        break;
      }

      if (res.kind === "model_error") {
        continue;
      }

      break;
    }

    if (rotateKey) continue;
  }

  return null;
}

export interface OpenAiSpeechBlock {
  text: string;
  role?: OpenAiVoiceRole;
  voice?: string;
  pauseAfterMs?: number;
}

/**
 * Split long blocks, synthesize in parallel workers, and master/stitch into one 44.1 kHz 128 kbps MP3 buffer.
 */
export async function synthesizeBlocksWithOpenAiTts(
  blocks: OpenAiSpeechBlock[],
  opts?: {
    model?: string;
    slow?: boolean;
    timeoutMs?: number;
    concurrency?: number;
  }
): Promise<{ buffer: Buffer; model: string; voice: string } | null> {
  if (!hasOpenAiTtsKeys() || blocks.length === 0) return null;

  const segments: Array<{
    text: string;
    role: OpenAiVoiceRole;
    voice?: string;
    pauseAfterMs: number;
  }> = [];

  for (const block of blocks) {
    const parts = splitTextForOpenAiTts(block.text, OPENAI_TTS_MAX_CHUNK_CHARS);
    for (let i = 0; i < parts.length; i++) {
      const isLastPart = i === parts.length - 1;
      segments.push({
        text: parts[i],
        role: block.role || "ar",
        voice: block.voice,
        pauseAfterMs: isLastPart ? block.pauseAfterMs ?? 0 : 120,
      });
    }
  }

  if (segments.length === 0) return null;

  const clips: Array<{ buffer: Buffer; pauseAfterMs: number }> = new Array(segments.length);
  let nextIdx = 0;
  let failed = false;
  let usedModel = "";
  let usedVoice = "";

  const workerCount = Math.min(Math.max(1, opts?.concurrency ?? 3), segments.length);
  const worker = async () => {
    while (!failed) {
      const i = nextIdx++;
      if (i >= segments.length) return;
      const seg = segments[i];
      const res = await synthesizeWithOpenAiTts({
        text: seg.text,
        role: seg.role,
        voice: seg.voice,
        model: opts?.model,
        slow: opts?.slow,
        timeoutMs: opts?.timeoutMs ?? 45_000,
      });
      if (!res) {
        failed = true;
        return;
      }
      if (!usedModel) usedModel = res.model;
      if (!usedVoice) usedVoice = res.voice;
      clips[i] = { buffer: res.buffer, pauseAfterMs: seg.pauseAfterMs };
    }
  };

  await Promise.all(Array.from({ length: workerCount }, worker));
  if (failed || clips.some((c) => !c)) return null;

  const buffer = await concatAndMasterMp3Clips(clips);
  return {
    buffer,
    model: usedModel || getOpenAiTtsModel(),
    voice: usedVoice || getOpenAiVoice("ar"),
  };
}
