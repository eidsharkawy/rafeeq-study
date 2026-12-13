import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { resolveChildAccess } from "@/lib/auth";
import { synthesizeWithEdgeTts } from "@/lib/edge-tts";
import {
  getElevenLabsShortModel,
  getElevenLabsVoice,
  hasElevenLabsKeys,
  synthesizeWithElevenLabs,
} from "@/lib/elevenlabs";
import {
  getOpenAiTtsModel,
  getOpenAiVoice,
  hasOpenAiTtsKeys,
  synthesizeWithOpenAiTts,
  type OpenAiVoiceRole,
} from "@/lib/openai-tts";
import { allowRequest, getClientIp } from "@/lib/rate-limit";
import { hasPhononConfig, synthesizeWithPhonon } from "@/lib/phonon-tts";
import {
  buildTtsCacheKey,
  edgeVoiceForAccent,
  isSpeakableText,
  normalizeTtsAccent,
  prepareEgyptianSpeechText,
  type TtsAccent,
} from "@/lib/tts-core";
import { isSpokenFushaEnabled, toSpokenFusha, type SpokenContentKind } from "@/lib/spoken-fusha";

export const runtime = "nodejs";

const CACHE_MAX_BYTES = 500 * 1024 * 1024;
const CACHE_TARGET_BYTES = 450 * 1024 * 1024;
const CACHE_CHECK_INTERVAL_MS = 10 * 60 * 1000;
const MAX_TEXT_LENGTH = 260;

interface SynthOutcome {
  buffer: Buffer;
  cacheOnDisk: boolean;
  source: string;
}

declare global {
  var __rafeeqTtsCacheCheck: { lastAt: number; writes: number } | undefined;
  var __rafeeqTtsInflight: Map<string, Promise<SynthOutcome | null>> | undefined;
}

/** Keep the audio cache under CACHE_MAX_BYTES by evicting least-recently-used files. */
function enforceCacheCap(dir: string) {
  const state = (globalThis.__rafeeqTtsCacheCheck ||= { lastAt: 0, writes: 0 });
  state.writes += 1;
  const now = Date.now();
  if (now - state.lastAt < CACHE_CHECK_INTERVAL_MS && state.writes < 200) return;
  state.lastAt = now;
  state.writes = 0;
  try {
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".mp3"))
      .map((f) => {
        const full = path.join(dir, f);
        const st = fs.statSync(full);
        return { full, size: st.size, mtime: st.mtimeMs };
      });
    let total = files.reduce((acc, f) => acc + f.size, 0);
    if (total <= CACHE_MAX_BYTES) return;
    files.sort((a, b) => a.mtime - b.mtime);
    for (const f of files) {
      if (total <= CACHE_TARGET_BYTES) break;
      try {
        fs.unlinkSync(f.full);
        total -= f.size;
      } catch {
        // ignore
      }
    }
  } catch {
    // non-fatal
  }
}

function getCacheDir(): string {
  const dbPath =
    process.env.DATABASE_PATH || path.join(process.cwd(), "data", "rafeeq.db");
  const dir = path.join(path.dirname(dbPath), "audio-cache");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function fetchAudioBuffer(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (
      contentType &&
      !contentType.includes("audio") &&
      !contentType.includes("octet-stream")
    ) {
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length >= 400 ? buf : null;
  } catch {
    return null;
  }
}

function elevenLabsVoiceForAccent(accent: TtsAccent): string {
  if (accent === "ar-EG") return getElevenLabsVoice("ar");
  if (accent === "en-GB") return getElevenLabsVoice("en-GB");
  return getElevenLabsVoice("en-US");
}

function openAiRoleForAccent(accent: TtsAccent): OpenAiVoiceRole {
  return accent === "ar-EG" ? "ar" : accent;
}

async function synthesize(
  accent: TtsAccent,
  text: string,
  slow: boolean
): Promise<SynthOutcome | null> {
  // Tier 0 (Arabic only): Phonon local service, primary voice.
  // Short timeout + permanent disk cache; null falls through immediately.
  const phononAr = accent === "ar-EG" && hasPhononConfig();
  if (phononAr) {
    const phRes = await synthesizeWithPhonon({
      text,
      timeoutMs: 15_000,
    });
    if (phRes) {
      return { buffer: phRes.buffer, cacheOnDisk: true, source: "phonon" };
    }
  }

  // Primary (all accents): OpenAI `gpt-4o-mini-tts` natural human-like audio.
  // A fallback result is not disk cached under the Phonon namespace, so
  // Phonon is retried next time (its 60s cooldown bounds added latency).
  if (hasOpenAiTtsKeys()) {
    const oaRes = await synthesizeWithOpenAiTts({
      text,
      role: openAiRoleForAccent(accent),
      slow,
      timeoutMs: 12_000,
    });
    if (oaRes) {
      return {
        buffer: oaRes.buffer,
        cacheOnDisk: !phononAr,
        source: `openai:${oaRes.model}`,
      };
    }
  }

  // Tier 2: ElevenLabs Flash v2.5 natural human-like audio
  if (hasElevenLabsKeys()) {
    const elRes = await synthesizeWithElevenLabs({
      text,
      voiceId: elevenLabsVoiceForAccent(accent),
      modelId: getElevenLabsShortModel(),
      fallbackModels: ["eleven_v3", "eleven_multilingual_v2"],
      languageCode: accent === "ar-EG" ? "ar" : "en",
      slow,
      timeoutMs: 8000,
    });
    if (elRes) {
      return {
        buffer: elRes.buffer,
        cacheOnDisk: !phononAr,
        source: `elevenlabs:${elRes.modelId}`,
      };
    }
  }

  const allowFallbackDiskCache =
    !hasOpenAiTtsKeys() && !hasElevenLabsKeys() && !phononAr;

  if (accent === "ar-EG") {
    const edgeBuf = await synthesizeWithEdgeTts({
      text,
      voice: edgeVoiceForAccent("ar-EG"),
      rate: slow ? "-18%" : "+0%",
    });
    if (edgeBuf) {
      return { buffer: edgeBuf, cacheOnDisk: allowFallbackDiskCache, source: "edge-neural" };
    }

    const googleArUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
      text
    )}&tl=ar&client=tw-ob${slow ? "&ttsspeed=0.24" : ""}`;
    const googleArBuf = await fetchAudioBuffer(googleArUrl);
    if (googleArBuf) {
      return { buffer: googleArBuf, cacheOnDisk: false, source: "google-fallback" };
    }
    return null;
  }

  const edgeEnBuf = await synthesizeWithEdgeTts({
    text,
    voice: edgeVoiceForAccent(accent),
    rate: slow ? "-22%" : "+0%",
  });
  if (edgeEnBuf) {
    return { buffer: edgeEnBuf, cacheOnDisk: allowFallbackDiskCache, source: "edge-neural" };
  }

  if (!slow) {
    const youdaoUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(
      text
    )}&type=${accent === "en-GB" ? 1 : 2}`;
    const youdaoBuf = await fetchAudioBuffer(youdaoUrl);
    if (youdaoBuf) {
      return { buffer: youdaoBuf, cacheOnDisk: allowFallbackDiskCache, source: "youdao" };
    }
  }

  const googleUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
    text
  )}&tl=${accent}&client=tw-ob${slow ? "&ttsspeed=0.24" : ""}`;
  const googleBuf = await fetchAudioBuffer(googleUrl);
  if (googleBuf) {
    return { buffer: googleBuf, cacheOnDisk: allowFallbackDiskCache, source: "google" };
  }

  return null;
}

function writeCacheAtomic(cachePath: string, buffer: Buffer): void {
  const tmpPath = `${cachePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, cachePath);
    enforceCacheCap(path.dirname(cachePath));
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup failure
    }
  }
}

export async function GET(request: Request) {
  const access = await resolveChildAccess(request);
  if (!access.isParent && !access.isStudent) {
    return NextResponse.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 });
  }
  const who = access.parentId || access.childId || "anon";
  if (
    !allowRequest(`tts:ip:${getClientIp(request)}`, 240, 60 * 1000) ||
    !allowRequest(`tts:user:${who}`, 240, 60 * 1000)
  ) {
    return NextResponse.json({ error: "طلبات كثيرة، انتظر قليلاً" }, { status: 429 });
  }

  const { searchParams } = new URL(request.url);
  const rawText = (searchParams.get("text") || searchParams.get("word") || "")
    .replace(/\s+/g, " ")
    .trim();
  const accent = normalizeTtsAccent(
    searchParams.get("accent") || searchParams.get("lang")
  );
  const slow =
    searchParams.get("slow") === "1" || searchParams.get("slow") === "true";

  // All Arabic speech is simple Fusha with Phonon primary
  // (RAFIQ_SPOKEN_FUSHA=1): summaries/stories/word cards and the
  // encouragement/instruction templates (no kind) alike.
  // The spoken text feeds the cache key, so audio is stored with its spoken copy.
  const kindParam = searchParams.get("kind");
  const spokenKind: SpokenContentKind =
    kindParam === "summary" ||
    kindParam === "story" ||
    kindParam === "word-card" ||
    kindParam === "encouragement" ||
    kindParam === "instruction"
      ? kindParam
      : "instruction";
  const text =
    accent === "ar-EG" && isSpokenFushaEnabled()
      ? toSpokenFusha(rawText, spokenKind)
      : accent === "ar-EG"
        ? prepareEgyptianSpeechText(rawText)
        : rawText;

  if (!text || text.length > MAX_TEXT_LENGTH || !isSpeakableText(text)) {
    return NextResponse.json({ error: "Invalid text" }, { status: 400 });
  }

  const baseKey = buildTtsCacheKey(accent, text, slow);
  const role = openAiRoleForAccent(accent);
  // Separate namespaces so fallback caches never mask natural-voice upgrades.
  const cacheKey =
    accent === "ar-EG" && hasPhononConfig()
      ? `ph-v1:${baseKey}`
      : hasOpenAiTtsKeys()
        ? `oa-v1:${getOpenAiTtsModel()}:${getOpenAiVoice(role)}:${baseKey}`
        : hasElevenLabsKeys()
          ? `el-v3:${baseKey}`
          : baseKey;
  const hash = crypto
    .createHash("sha256")
    .update(cacheKey)
    .digest("hex")
    .slice(0, 32);
  const cachePath = path.join(getCacheDir(), `${hash}.mp3`);

  if (fs.existsSync(cachePath)) {
    try {
      const buf = fs.readFileSync(cachePath);
      if (buf.length >= 400) {
        const nowDate = new Date();
        fs.utimes(cachePath, nowDate, nowDate, () => {});
        return new NextResponse(new Uint8Array(buf), {
          status: 200,
          headers: {
            "Content-Type": "audio/mpeg",
            "Cache-Control": "private, max-age=31536000, immutable",
            "X-TTS-Source": "cache",
          },
        });
      }
    } catch {
      // fall through to re-synthesize
    }
  }

  const inflight = (globalThis.__rafeeqTtsInflight ||= new Map());
  let task = inflight.get(hash);
  if (!task) {
    task = synthesize(accent, text, slow).finally(() => {
      inflight.delete(hash);
    });
    inflight.set(hash, task);
  }

  const outcome = await task;
  if (!outcome) {
    return NextResponse.json({ error: "Audio unavailable" }, { status: 404 });
  }

  if (outcome.cacheOnDisk) {
    writeCacheAtomic(cachePath, outcome.buffer);
  }

  return new NextResponse(new Uint8Array(outcome.buffer), {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": outcome.cacheOnDisk
        ? "private, max-age=31536000, immutable"
        : "private, max-age=300",
      "X-TTS-Source": outcome.source,
    },
  });
}
