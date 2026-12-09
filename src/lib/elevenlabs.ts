import crypto from "node:crypto";
import {
  DEFAULT_MODEL_LONG,
  DEFAULT_MODEL_SHORT,
  DEFAULT_VOICE_AR,
  DEFAULT_VOICE_EN_GB,
  DEFAULT_VOICE_EN_US,
  DEFAULT_VOICE_STUDENT,
  DEFAULT_VOICE_TEACHER,
  classifyElevenLabsError,
  elevenLabsFallbackReason,
  parseDialogueTurns,
  parseElevenLabsCreditsRemaining,
  splitTextForElevenLabs,
  type DialogueTurn,
  type ElevenLabsErrorKind,
  type ElevenLabsVoiceRole,
} from "./elevenlabs-core";
import { concatAndMasterMp3Clips } from "./media-storage";

export {
  DEFAULT_MODEL_LONG,
  DEFAULT_MODEL_SHORT,
  DEFAULT_VOICE_AR,
  DEFAULT_VOICE_EN_GB,
  DEFAULT_VOICE_EN_US,
  DEFAULT_VOICE_STUDENT,
  DEFAULT_VOICE_TEACHER,
  classifyElevenLabsError,
  elevenLabsFallbackReason,
  parseDialogueTurns,
  parseElevenLabsCreditsRemaining,
  splitTextForElevenLabs,
  type DialogueTurn,
  type ElevenLabsErrorKind,
  type ElevenLabsVoiceRole,
};

interface ElevenLabsState {
  keyCursor: number;
  cooldowns: Map<string, number>;
  lastError: { kind: ElevenLabsErrorKind; detail: string; at: string } | null;
}

declare global {
  var __rafeeqElevenLabs: ElevenLabsState | undefined;
}

function getState(): ElevenLabsState {
  if (!globalThis.__rafeeqElevenLabs) {
    globalThis.__rafeeqElevenLabs = { keyCursor: 0, cooldowns: new Map(), lastError: null };
  }
  return globalThis.__rafeeqElevenLabs;
}

function keyTag(apiKey: string): string {
  return crypto.createHash("sha256").update(apiKey).digest("hex").slice(0, 12);
}

export function getElevenLabsApiKeys(): string[] {
  const combined = [
    process.env.ELEVENLABS_API_KEYS || "",
    process.env.ELEVENLABS_API_KEY || "",
  ]
    .filter(Boolean)
    .join(",");

  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of combined.split(/[,;\n\r]+/)) {
    const clean = part.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function hasElevenLabsKeys(): boolean {
  return getElevenLabsApiKeys().length > 0;
}

export function getElevenLabsVoice(role: ElevenLabsVoiceRole): string {
  switch (role) {
    case "teacher":
      return (process.env.ELEVENLABS_VOICE_TEACHER || "").trim() || DEFAULT_VOICE_TEACHER;
    case "student":
      return (process.env.ELEVENLABS_VOICE_STUDENT || "").trim() || DEFAULT_VOICE_STUDENT;
    case "en-US":
      return (process.env.ELEVENLABS_VOICE_EN_US || "").trim() || DEFAULT_VOICE_EN_US;
    case "en-GB":
      return (process.env.ELEVENLABS_VOICE_EN_GB || "").trim() || DEFAULT_VOICE_EN_GB;
    case "ar":
    default:
      return (process.env.ELEVENLABS_VOICE_AR || "").trim() || DEFAULT_VOICE_AR;
  }
}

export function getElevenLabsLongModel(): string {
  return (process.env.ELEVENLABS_MODEL_LONG || "").trim() || DEFAULT_MODEL_LONG;
}

export function getElevenLabsShortModel(): string {
  return (process.env.ELEVENLABS_MODEL_SHORT || "").trim() || DEFAULT_MODEL_SHORT;
}

export function getElevenLabsConfigSignature(): string {
  return `${getElevenLabsLongModel()}:${getElevenLabsVoice("ar")}`;
}

function buildRequestBody(opts: {
  text: string;
  modelId: string;
  languageCode?: "ar" | "en";
  slow?: boolean;
}): string {
  const { text, modelId, languageCode, slow } = opts;
  if (modelId === "eleven_v3") {
    // eleven_v3 only accepts `stability` in {0.0, 0.5, 1.0} and rejects style/speed/language_code
    return JSON.stringify({
      text,
      model_id: "eleven_v3",
      voice_settings: { stability: 0.5 },
    });
  }

  const supportsLangCode =
    modelId === "eleven_flash_v2_5" || modelId === "eleven_turbo_v2_5";

  return JSON.stringify({
    text,
    model_id: modelId,
    ...(languageCode && supportsLangCode ? { language_code: languageCode } : {}),
    voice_settings: {
      stability: 0.5,
      similarity_boost: 0.78,
      style: 0.3,
      use_speaker_boost: true,
      speed: slow ? 0.78 : 0.98,
    },
  });
}

async function callElevenLabsTtsOnce(params: {
  apiKey: string;
  voiceId: string;
  modelId: string;
  text: string;
  languageCode?: "ar" | "en";
  slow?: boolean;
  timeoutMs: number;
}): Promise<
  | { ok: true; buffer: Buffer }
  | {
      ok: false;
      kind: "unauthorized" | "payment_required" | "quota" | "rate_limit" | "model_error" | "other";
      status: number;
      detail: string;
    }
> {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
    params.voiceId
  )}?output_format=mp3_44100_128`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "xi-api-key": params.apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: buildRequestBody({
        text: params.text,
        modelId: params.modelId,
        languageCode: params.languageCode,
        slow: params.slow,
      }),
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
  return { ok: false, kind: classifyElevenLabsError(res.status, detail), status: res.status, detail };
}

export interface ElevenLabsLastError {
  kind: ElevenLabsErrorKind;
  reasonAr: string;
  creditsRemaining: number | null;
  at: string;
}

/** Why the natural voice last failed (quota etc.), for honest UI instead of silent fallback. */
export function getElevenLabsLastError(): ElevenLabsLastError | null {
  const last = getState().lastError;
  if (!last) return null;
  return {
    kind: last.kind,
    reasonAr: elevenLabsFallbackReason(last.kind),
    creditsRemaining: parseElevenLabsCreditsRemaining(last.detail),
    at: last.at,
  };
}

export async function synthesizeWithElevenLabs(opts: {
  text: string;
  voiceId?: string;
  fallbackVoiceId?: string;
  modelId?: string;
  fallbackModels?: string[];
  languageCode?: "ar" | "en";
  slow?: boolean;
  timeoutMs?: number;
}): Promise<{ buffer: Buffer; voiceId: string; modelId: string } | null> {
  const keys = getElevenLabsApiKeys();
  if (keys.length === 0) return null;

  const text = opts.text.trim();
  if (!text) return null;

  const primaryVoice = (opts.voiceId || "").trim() || getElevenLabsVoice("ar");
  const fallbackVoice = (opts.fallbackVoiceId || "").trim() || DEFAULT_VOICE_AR;
  const primaryModel = (opts.modelId || "").trim() || getElevenLabsLongModel();
  const modelList = Array.from(
    new Set([
      primaryModel,
      ...(opts.fallbackModels || ["eleven_multilingual_v2", "eleven_flash_v2_5"]),
    ])
  );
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
    for (const modelId of modelList) {
      let voiceToUse = primaryVoice;
      let triedFallbackVoice = primaryVoice === fallbackVoice;

      while (true) {
        const res = await callElevenLabsTtsOnce({
          apiKey,
          voiceId: voiceToUse,
          modelId,
          text,
          languageCode: opts.languageCode,
          slow: opts.slow,
          timeoutMs,
        });

        if (res.ok) {
          state.lastError = null;
          state.keyCursor = (keyIdx + 1) % keys.length;
          return { buffer: res.buffer, voiceId: voiceToUse, modelId };
        }

        state.lastError = { kind: res.kind, detail: res.detail.slice(0, 300), at: new Date().toISOString() };
        console.error(`[elevenlabs] ${res.kind} (${res.status}): ${res.detail.slice(0, 200)}`);
        if (res.kind === "unauthorized") {
          state.cooldowns.set(tag, Date.now() + 60 * 60 * 1000);
          rotateKey = true;
          break;
        }

        if (res.kind === "payment_required") {
          if (!triedFallbackVoice) {
            voiceToUse = fallbackVoice;
            triedFallbackVoice = true;
            continue;
          }
          state.cooldowns.set(tag, Date.now() + 30 * 60 * 1000);
          rotateKey = true;
          break;
        }

        if (res.kind === "quota") {
          state.cooldowns.set(tag, Date.now() + 30 * 60 * 1000);
          rotateKey = true;
          break;
        }

        if (res.kind === "rate_limit") {
          state.cooldowns.set(tag, Date.now() + 60 * 1000);
          rotateKey = true;
          break;
        }

        if (res.kind === "model_error") {
          // Try next model on the same key
          break;
        }

        // Transient/other error: try next model or key
        break;
      }

      if (rotateKey) break;
    }
  }

  return null;
}

export interface ElevenLabsSpeechBlock {
  text: string;
  voiceId?: string;
  fallbackVoiceId?: string;
  pauseAfterMs?: number;
}

/**
 * Split long blocks, synthesize in small concurrency (max 2) so free-tier keys are never throttled,
 * and stitch/master into a single 44.1 kHz 128 kbps MP3 buffer.
 */
export async function synthesizeBlocksWithElevenLabs(
  blocks: ElevenLabsSpeechBlock[],
  opts?: {
    modelId?: string;
    fallbackModels?: string[];
    languageCode?: "ar" | "en";
    timeoutMs?: number;
  }
): Promise<{ buffer: Buffer; voiceId: string; modelId: string } | null> {
  if (!hasElevenLabsKeys() || blocks.length === 0) return null;

  const segments: Array<{
    text: string;
    voiceId?: string;
    fallbackVoiceId?: string;
    pauseAfterMs: number;
  }> = [];

  for (const block of blocks) {
    const parts = splitTextForElevenLabs(block.text, 1600);
    for (let i = 0; i < parts.length; i++) {
      const isLastPart = i === parts.length - 1;
      segments.push({
        text: parts[i],
        voiceId: block.voiceId,
        fallbackVoiceId: block.fallbackVoiceId,
        pauseAfterMs: isLastPart ? block.pauseAfterMs ?? 0 : 120,
      });
    }
  }

  if (segments.length === 0) return null;

  const clips: Array<{ buffer: Buffer; pauseAfterMs: number }> = new Array(segments.length);
  let nextIdx = 0;
  let failed = false;
  let usedVoice = "";
  let usedModel = "";

  const worker = async () => {
    while (!failed) {
      const i = nextIdx++;
      if (i >= segments.length) return;
      const seg = segments[i];
      const res = await synthesizeWithElevenLabs({
        text: seg.text,
        voiceId: seg.voiceId,
        fallbackVoiceId: seg.fallbackVoiceId,
        modelId: opts?.modelId,
        fallbackModels: opts?.fallbackModels,
        languageCode: opts?.languageCode,
        timeoutMs: opts?.timeoutMs ?? 45_000,
      });
      if (!res) {
        failed = true;
        return;
      }
      if (!usedVoice) usedVoice = res.voiceId;
      if (!usedModel) usedModel = res.modelId;
      clips[i] = { buffer: res.buffer, pauseAfterMs: seg.pauseAfterMs };
    }
  };

  await Promise.all(Array.from({ length: Math.min(2, segments.length) }, worker));
  if (failed || clips.some((c) => !c)) return null;

  const buffer = await concatAndMasterMp3Clips(clips);
  return {
    buffer,
    voiceId: usedVoice || getElevenLabsVoice("ar"),
    modelId: usedModel || getElevenLabsLongModel(),
  };
}
