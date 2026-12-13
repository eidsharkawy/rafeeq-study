"use client";

import {
  AUDIO_KEEPALIVE_IDLE_MS,
  AUDIO_TAIL_PAD_MS,
  computePreRollMs,
  padPcmChannel,
  splitStoryParagraphsToChunks,
  type TtsAccent,
} from "./tts-core";

const MAX_CACHE_ENTRIES = 200;
const MAX_TTS_TEXT_LENGTH = 260;

let cachedVoices: SpeechSynthesisVoice[] = [];
let activeAudio: HTMLAudioElement | null = null;
let activeAudioBlobUrl: string | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeTimer: ReturnType<typeof setTimeout> | null = null;
let activeCancelResolver: (() => void) | null = null;
let speakRequestId = 0;

// In-memory LRU client cache: cacheKey -> MP3 ArrayBuffer
const audioBytesCache = new Map<string, ArrayBuffer>();

let audioCtx: AudioContext | null = null;
let keepaliveOsc: OscillatorNode | null = null;
let keepaliveGain: GainNode | null = null;
let keepaliveStartedAt = 0;
let keepaliveIdleTimer: ReturnType<typeof setTimeout> | null = null;

export function isTtsSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function getAvailableEnglishVoices(): SpeechSynthesisVoice[] {
  if (!isTtsSupported()) return [];
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices.filter((v) => v.lang.toLowerCase().startsWith("en"));
}

function pickBestEnglishVoice(accent: "en-US" | "en-GB"): SpeechSynthesisVoice | null {
  const voices = getAvailableEnglishVoices();
  if (voices.length === 0) return null;

  const targetLang = accent.toLowerCase();
  const exactMatches = voices.filter(
    (v) => v.lang.toLowerCase().replace("_", "-") === targetLang
  );
  const langPool = exactMatches.length > 0 ? exactMatches : voices;

  // Prefer localService voices first so desktop doesn't clip the start while buffering cloud TTS
  const localPool = langPool.filter((v) => v.localService);
  const pool = localPool.length > 0 ? localPool : langPool;

  const preferredKeywords = [
    "natural",
    "aria",
    "jenny",
    "samantha",
    "daniel",
    "zira",
    "david",
    "mark",
    "google",
  ];
  for (const kw of preferredKeywords) {
    const found = pool.find((v) => v.name.toLowerCase().includes(kw));
    if (found) return found;
  }

  return pool[0] || null;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function stopKeepalive() {
  if (keepaliveIdleTimer) {
    clearTimeout(keepaliveIdleTimer);
    keepaliveIdleTimer = null;
  }
  if (keepaliveOsc) {
    try {
      keepaliveOsc.stop();
    } catch {
      // ignore
    }
    try {
      keepaliveOsc.disconnect();
    } catch {
      // ignore
    }
    keepaliveOsc = null;
  }
  if (keepaliveGain) {
    try {
      keepaliveGain.disconnect();
    } catch {
      // ignore
    }
    keepaliveGain = null;
  }
  keepaliveStartedAt = 0;
}

function resetKeepaliveIdleTimer() {
  if (keepaliveIdleTimer) {
    clearTimeout(keepaliveIdleTimer);
  }
  keepaliveIdleTimer = setTimeout(() => {
    stopKeepalive();
  }, AUDIO_KEEPALIVE_IDLE_MS);
}

/**
 * Synchronously unlocks Web Audio inside the user gesture and keeps a sub-audible (~-88 dBFS)
 * stream open between rapid clicks so Bluetooth/HDMI/Windows DACs stay awake without clipping.
 */
function primeAudioContextSync(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    if (!keepaliveOsc) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(120, ctx.currentTime);
      gain.gain.setValueAtTime(0.00004, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      keepaliveOsc = osc;
      keepaliveGain = gain;
      keepaliveStartedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    }
    resetKeepaliveIdleTimer();
  } catch {
    // Ignore hardware wake failure
  }
}

export function ensureAudioHardwareWarm(): void {
  primeAudioContextSync();
}

function revokeActiveBlobUrl() {
  if (activeAudioBlobUrl) {
    try {
      URL.revokeObjectURL(activeAudioBlobUrl);
    } catch {
      // ignore
    }
    activeAudioBlobUrl = null;
  }
}

export function stopSpeaking() {
  speakRequestId += 1;
  if (activeCancelResolver) {
    const cancelResolve = activeCancelResolver;
    activeCancelResolver = null;
    cancelResolve();
  }
  if (activeTimer) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }
  if (activeBufferSource) {
    try {
      activeBufferSource.onended = null;
      activeBufferSource.stop();
    } catch {
      // ignore
    }
    try {
      activeBufferSource.disconnect();
    } catch {
      // ignore
    }
    activeBufferSource = null;
  }
  if (activeAudio) {
    try {
      activeAudio.onplay = null;
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.onloadedmetadata = null;
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  revokeActiveBlobUrl();
  if (activeUtterance) {
    activeUtterance.onstart = null;
    activeUtterance.onend = null;
    activeUtterance.onerror = null;
    activeUtterance = null;
  }
  if (isTtsSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function setCachedBytes(key: string, bytes: ArrayBuffer) {
  if (audioBytesCache.has(key)) {
    audioBytesCache.delete(key);
  }
  while (audioBytesCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = audioBytesCache.keys().next().value;
    if (oldest === undefined) break;
    audioBytesCache.delete(oldest);
  }
  audioBytesCache.set(key, bytes);
}

async function fetchAudioBytes(url: string, cacheKey: string): Promise<ArrayBuffer | null> {
  const cached = audioBytesCache.get(cacheKey);
  if (cached) {
    audioBytesCache.delete(cacheKey);
    audioBytesCache.set(cacheKey, cached);
    return cached;
  }

  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 400) return null;
    setCachedBytes(cacheKey, buf);
    return buf;
  } catch {
    return null;
  }
}

async function playAudioBytesNoClip(
  bytes: ArrayBuffer,
  reqId: number,
  options?: {
    playbackRate?: number;
    onStart?: () => void;
    onEnd?: () => void;
  }
): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    if (reqId !== speakRequestId) return true;

    const decoded = await ctx.decodeAudioData(bytes.slice(0));
    if (reqId !== speakRequestId) return true;

    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    const warmMs = keepaliveOsc ? Math.max(0, nowMs - keepaliveStartedAt) : 0;
    const preRollMs = computePreRollMs(warmMs);
    const tailPadMs = AUDIO_TAIL_PAD_MS;

    const preSamples = Math.max(0, Math.round((decoded.sampleRate * preRollMs) / 1000));
    const tailSamples = Math.max(0, Math.round((decoded.sampleRate * tailPadMs) / 1000));
    const paddedLen = Math.max(1, preSamples + decoded.length + tailSamples);
    const padded = ctx.createBuffer(decoded.numberOfChannels, paddedLen, decoded.sampleRate);

    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      const paddedChannel = padPcmChannel(
        decoded.getChannelData(ch),
        decoded.sampleRate,
        preRollMs,
        tailPadMs
      );
      padded.getChannelData(ch).set(paddedChannel);
    }

    const src = ctx.createBufferSource();
    src.buffer = padded;
    const rate = options?.playbackRate ?? 1.0;
    src.playbackRate.value = rate;
    src.connect(ctx.destination);

    resetKeepaliveIdleTimer();
    activeBufferSource = src;

    let ended = false;
    const finish = () => {
      if (ended) return;
      ended = true;
      if (activeTimer) {
        clearTimeout(activeTimer);
        activeTimer = null;
      }
      if (activeBufferSource === src) {
        activeBufferSource = null;
      }
      try {
        src.disconnect();
      } catch {
        // ignore
      }
      if (reqId === speakRequestId) {
        options?.onEnd?.();
      }
    };

    const safetyMs = Math.min(
      30_000,
      Math.max(1500, Math.round((padded.duration / Math.max(0.25, rate)) * 1000) + 600)
    );
    activeTimer = setTimeout(finish, safetyMs);
    src.onended = finish;

    options?.onStart?.();
    src.start(0);
    return true;
  } catch {
    return false;
  }
}

async function playAudioBlobFallback(
  bytes: ArrayBuffer,
  reqId: number,
  options?: {
    playbackRate?: number;
    onStart?: () => void;
    onEnd?: () => void;
  }
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
  try {
    const audio = new Audio(blobUrl);
    activeAudio = audio;
    activeAudioBlobUrl = blobUrl;
    audio.playbackRate = options?.playbackRate ?? 1.0;
    if ("preservesPitch" in audio) {
      (audio as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = true;
    }

    let settled = false;
    const cleanup = (notifyEnd: boolean) => {
      if (settled) return;
      settled = true;
      if (activeAudio === audio) {
        activeAudio = null;
      }
      if (activeAudioBlobUrl === blobUrl) {
        revokeActiveBlobUrl();
      } else {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // ignore
        }
      }
      if (notifyEnd && reqId === speakRequestId) {
        options?.onEnd?.();
      }
    };

    audio.onplay = () => {
      if (reqId === speakRequestId) options?.onStart?.();
    };
    audio.onended = () => cleanup(true);
    audio.onerror = () => cleanup(false);

    await audio.play();
    return true;
  } catch {
    if (activeAudioBlobUrl === blobUrl) {
      revokeActiveBlobUrl();
    } else {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // ignore
      }
    }
    activeAudio = null;
    return false;
  }
}

function speakWithWebSpeech(
  text: string,
  reqId: number,
  options?: {
    slow?: boolean;
    accent?: "en-US" | "en-GB";
    onStart?: () => void;
    onEnd?: () => void;
  }
) {
  if (!isTtsSupported()) {
    options?.onEnd?.();
    return;
  }

  const synth = window.speechSynthesis;
  const accent = options?.accent || "en-US";
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = accent;
  utterance.rate = options?.slow ? 0.65 : 0.92;
  utterance.pitch = 1.0;

  const bestVoice = pickBestEnglishVoice(accent);
  if (bestVoice) {
    utterance.voice = bestVoice;
  }

  utterance.onstart = () => {
    if (reqId === speakRequestId) options?.onStart?.();
  };
  utterance.onend = () => {
    if (activeUtterance === utterance) activeUtterance = null;
    if (reqId === speakRequestId) options?.onEnd?.();
  };
  utterance.onerror = () => {
    if (activeUtterance === utterance) activeUtterance = null;
    if (reqId === speakRequestId) options?.onEnd?.();
  };

  primeAudioContextSync();
  activeTimer = setTimeout(() => {
    activeTimer = null;
    if (reqId !== speakRequestId) return;
    try {
      synth.resume();
    } catch {
      // ignore
    }
    activeUtterance = utterance;
    synth.speak(utterance);
  }, 280);
}

function buildTtsUrl(text: string, accent: TtsAccent, slow: boolean, kind?: string): string {
  return `/api/tts?text=${encodeURIComponent(text)}&accent=${encodeURIComponent(accent)}${
    slow ? "&slow=1" : ""
  }${kind ? `&kind=${encodeURIComponent(kind)}` : ""}`;
}

export function speakEnglish(
  text: string,
  options?: {
    slow?: boolean;
    accent?: "en-US" | "en-GB";
    onStart?: () => void;
    onEnd?: () => void;
  }
) {
  primeAudioContextSync();

  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) {
    options?.onEnd?.();
    return;
  }

  stopSpeaking();
  const reqId = speakRequestId;

  const accent = options?.accent || "en-US";
  const slow = Boolean(options?.slow);

  if (clean.length <= MAX_TTS_TEXT_LENGTH) {
    void (async () => {
      const url = buildTtsUrl(clean, accent, slow);
      const cacheKey = `${accent}:${slow ? "slow:" : ""}${clean.toLowerCase()}`;
      const bytes = await fetchAudioBytes(url, cacheKey);
      if (reqId !== speakRequestId) return;

      if (bytes) {
        const playedWebAudio = await playAudioBytesNoClip(bytes, reqId, {
          playbackRate: 1.0,
          onStart: options?.onStart,
          onEnd: options?.onEnd,
        });
        if (reqId !== speakRequestId) return;
        if (playedWebAudio) return;

        const playedBlob = await playAudioBlobFallback(bytes, reqId, {
          playbackRate: 1.0,
          onStart: options?.onStart,
          onEnd: options?.onEnd,
        });
        if (reqId !== speakRequestId || playedBlob) return;
      }

      if (reqId === speakRequestId) {
        speakWithWebSpeech(clean, reqId, options);
      }
    })();
    return;
  }

  speakWithWebSpeech(clean, reqId, options);
}

/** Speak a game word in its own language: Arabic via Phonon/Fusha, English via English voice. */
export function speakWordAuto(
  text: string,
  options?: { slow?: boolean; accent?: "en-US" | "en-GB"; onStart?: () => void; onEnd?: () => void }
) {
  if (/[\u0600-\u06FF]/.test(text)) {
    void speakArabicAudio(text, { slow: options?.slow, kind: "word-card", onStart: options?.onStart, onEnd: options?.onEnd });
    return;
  }
  speakEnglish(text, options);
}

export async function speakArabicAudio(
  text: string,
  options?: {
    slow?: boolean;
    /** Content kind for the spoken-Fusha layer (all Arabic speaks Fusha). */
    kind?: "summary" | "story" | "word-card" | "encouragement" | "instruction";
    waitForEnd?: boolean;
    onStart?: () => void;
    onEnd?: () => void;
  }
): Promise<{ spoken: boolean; usedServer: boolean; cancelled?: boolean }> {
  primeAudioContextSync();

  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean || clean.length > MAX_TTS_TEXT_LENGTH) {
    return { spoken: false, usedServer: false };
  }

  stopSpeaking();
  const reqId = speakRequestId;
  const waitForEnd = Boolean(options?.waitForEnd);

  const runPlayback = (
    invoke: (notifyEnd: () => void) => Promise<{ ok: boolean; usedServer: boolean }>
  ): Promise<{ spoken: boolean; usedServer: boolean; cancelled?: boolean }> => {
    return new Promise((resolve) => {
      let finished = false;
      let usedServer = false;
      const done = (res: { spoken: boolean; usedServer: boolean; cancelled?: boolean }) => {
        if (finished) return;
        finished = true;
        if (activeCancelResolver === onCancel) activeCancelResolver = null;
        if (res.spoken) options?.onEnd?.();
        resolve(res);
      };
      const onCancel = () => {
        done({ spoken: false, usedServer: false, cancelled: true });
      };
      activeCancelResolver = onCancel;

      void invoke(() => {
        if (reqId !== speakRequestId) {
          done({ spoken: false, usedServer: false, cancelled: true });
        } else {
          done({ spoken: true, usedServer });
        }
      }).then((started) => {
        if (reqId !== speakRequestId) {
          done({ spoken: false, usedServer: false, cancelled: true });
          return;
        }
        if (!started.ok) {
          done({ spoken: false, usedServer: false });
          return;
        }
        usedServer = started.usedServer;
        if (!waitForEnd) {
          if (activeCancelResolver === onCancel) activeCancelResolver = null;
          finished = true;
          resolve({ spoken: true, usedServer });
        }
      });
    });
  };

  const slow = Boolean(options?.slow);
  const url = buildTtsUrl(clean, "ar-EG", slow, options?.kind);
  const cacheKey = `ar-EG:${options?.kind ? `${options.kind}:` : ""}${slow ? "slow:" : ""}${clean}`;
  const bytes = await fetchAudioBytes(url, cacheKey);
  if (reqId !== speakRequestId) {
    return { spoken: false, usedServer: false, cancelled: true };
  }

  if (bytes) {
    const serverOutcome = await runPlayback(async (notifyEnd) => {
      const playedWebAudio = await playAudioBytesNoClip(bytes, reqId, {
        playbackRate: 1.0,
        onStart: options?.onStart,
        onEnd: notifyEnd,
      });
      if (reqId !== speakRequestId) return { ok: false, usedServer: true };
      if (playedWebAudio) return { ok: true, usedServer: true };

      const playedBlob = await playAudioBlobFallback(bytes, reqId, {
        playbackRate: 1.0,
        onStart: options?.onStart,
        onEnd: notifyEnd,
      });
      return { ok: playedBlob, usedServer: true };
    });
    if (serverOutcome.spoken || serverOutcome.cancelled) return serverOutcome;
  }

  if (!isTtsSupported() || reqId !== speakRequestId) {
    return { spoken: false, usedServer: false, cancelled: reqId !== speakRequestId };
  }

  return runPlayback(async (notifyEnd) => {
    const synth = window.speechSynthesis;
    const voices = synth.getVoices();
    const arVoice = voices.find((v) => v.lang.toLowerCase().startsWith("ar")) || null;
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = "ar-EG";
    utter.rate = slow ? 0.68 : 0.92;
    if (arVoice) utter.voice = arVoice;
    utter.onstart = () => {
      if (reqId === speakRequestId) options?.onStart?.();
    };
    utter.onend = () => {
      if (activeUtterance === utter) activeUtterance = null;
      notifyEnd();
    };
    utter.onerror = () => {
      if (activeUtterance === utter) activeUtterance = null;
      notifyEnd();
    };
    try {
      synth.resume();
    } catch {
      // ignore
    }
    activeUtterance = utter;
    synth.speak(utter);
    return { ok: true, usedServer: false };
  });
}

export async function speakEnglishAudio(
  text: string,
  options?: {
    slow?: boolean;
    accent?: "en-US" | "en-GB";
    waitForEnd?: boolean;
    onStart?: () => void;
    onEnd?: () => void;
  }
): Promise<{ spoken: boolean; cancelled?: boolean }> {
  primeAudioContextSync();

  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return { spoken: false };

  stopSpeaking();
  const reqId = speakRequestId;
  const accent = options?.accent || "en-US";
  const slow = Boolean(options?.slow);
  const waitForEnd = Boolean(options?.waitForEnd);

  const bytes =
    clean.length <= MAX_TTS_TEXT_LENGTH
      ? await fetchAudioBytes(
          buildTtsUrl(clean, accent, slow),
          `${accent}:${slow ? "slow:" : ""}${clean.toLowerCase()}`
        )
      : null;

  if (reqId !== speakRequestId) return { spoken: false, cancelled: true };

  return new Promise((resolve) => {
    let finished = false;
    const finish = (res: { spoken: boolean; cancelled?: boolean }) => {
      if (finished) return;
      finished = true;
      if (activeCancelResolver === onCancel) activeCancelResolver = null;
      if (res.spoken) options?.onEnd?.();
      resolve(res);
    };
    const onCancel = () => finish({ spoken: false, cancelled: true });
    activeCancelResolver = onCancel;

    const finishAfterPlayback = () => {
      if (reqId !== speakRequestId) finish({ spoken: false, cancelled: true });
      else finish({ spoken: true });
    };

    void (async () => {
      if (bytes) {
        const playedWeb = await playAudioBytesNoClip(bytes, reqId, {
          playbackRate: 1.0,
          onStart: options?.onStart,
          onEnd: finishAfterPlayback,
        });
        if (reqId !== speakRequestId) {
          finish({ spoken: false, cancelled: true });
          return;
        }
        if (playedWeb) {
          if (!waitForEnd) {
            if (activeCancelResolver === onCancel) activeCancelResolver = null;
            finished = true;
            resolve({ spoken: true });
          }
          return;
        }

        const playedBlob = await playAudioBlobFallback(bytes, reqId, {
          playbackRate: 1.0,
          onStart: options?.onStart,
          onEnd: finishAfterPlayback,
        });
        if (reqId !== speakRequestId) {
          finish({ spoken: false, cancelled: true });
          return;
        }
        if (playedBlob) {
          if (!waitForEnd) {
            if (activeCancelResolver === onCancel) activeCancelResolver = null;
            finished = true;
            resolve({ spoken: true });
          }
          return;
        }
      }

      if (!isTtsSupported() || reqId !== speakRequestId) {
        finish({ spoken: false, cancelled: reqId !== speakRequestId });
        return;
      }

      speakWithWebSpeech(clean, reqId, {
        slow,
        accent,
        onStart: options?.onStart,
        onEnd: finishAfterPlayback,
      });
      if (!waitForEnd) {
        if (activeCancelResolver === onCancel) activeCancelResolver = null;
        finished = true;
        resolve({ spoken: true });
      }
    })();
  });
}

/**
 * قراءة فقرات القصة سطراً بسطر وبالتسلسل الكامل بدون مقاطعة السطر السابق.
 */
export async function speakStorySequence(
  paragraphs: readonly string[],
  options?: {
    lang?: "ar" | "en";
    accent?: "en-US" | "en-GB";
    /** "story" content kind for the spoken-Fusha layer. */
    kind?: "story";
    onParagraphChange?: (paragraphIndex: number | null) => void;
    isCancelled?: () => boolean;
  }
): Promise<boolean> {
  const chunks = splitStoryParagraphsToChunks(paragraphs, 220);
  if (chunks.length === 0) return false;

  const lang = options?.lang || "ar";
  for (const chunk of chunks) {
    if (options?.isCancelled?.()) {
      options?.onParagraphChange?.(null);
      return false;
    }
    options?.onParagraphChange?.(chunk.paragraphIndex);
    if (lang === "en") {
      const res = await speakEnglishAudio(chunk.text, {
        accent: options?.accent,
        waitForEnd: true,
      });
      if (res.cancelled || options?.isCancelled?.()) {
        options?.onParagraphChange?.(null);
        return false;
      }
    } else {
      const res = await speakArabicAudio(chunk.text, { waitForEnd: true, kind: options?.kind });
      if (res.cancelled || options?.isCancelled?.()) {
        options?.onParagraphChange?.(null);
        return false;
      }
    }
  }
  options?.onParagraphChange?.(null);
  return true;
}

// Phase 4: RafiqFace also plays the correct/wrong sound on mood change,
// while most games already play it themselves. De-duplicate the same sound
// fired within a short window so it is never heard twice for one answer.
let lastFeedback: { type: string; at: number } | null = null;

export function playFeedbackSound(
  type: "correct" | "wrong" | "complete" | "tap",
  enabled = true
) {
  if (!enabled) return;
  const nowMs = Date.now();
  if (lastFeedback && lastFeedback.type === type && nowMs - lastFeedback.at < 350) return;
  lastFeedback = { type, at: nowMs };
  primeAudioContextSync();
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  const playTone = (
    freq: number,
    startOffset: number,
    duration: number,
    gainPeak: number,
    wave: OscillatorType = "sine"
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };

  if (type === "tap") {
    playTone(520, 0, 0.06, 0.04, "sine");
  } else if (type === "correct") {
    playTone(523.25, 0, 0.14, 0.09, "triangle");
    playTone(659.25, 0.08, 0.18, 0.1, "triangle");
  } else if (type === "wrong") {
    playTone(280, 0, 0.14, 0.07, "sine");
    playTone(220, 0.1, 0.18, 0.06, "sine");
  } else if (type === "complete") {
    playTone(523.25, 0, 0.15, 0.09, "triangle");
    playTone(659.25, 0.1, 0.15, 0.09, "triangle");
    playTone(783.99, 0.2, 0.18, 0.1, "triangle");
    playTone(1046.5, 0.32, 0.35, 0.11, "triangle");
  }
}

/**
 * أصوات مطاردة القط والفأر الكوميدية: جري سريع، خبطة مطرقة،
 * صفارة انزلاق و«بوينج» — كلها مولّدة بـ Web Audio من غير ملفات،
 * خفيفة وفوق صوت الصح/الغلط المعتاد، وبتحترم كتم الصوت.
 */
export function playChaseSound(kind: "mouse-attack" | "cat-attack", enabled = true) {
  if (!enabled) return;
  primeAudioContextSync();
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  const tone = (
    from: number,
    to: number,
    startOffset: number,
    duration: number,
    gainPeak: number,
    wave: OscillatorType = "sine"
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, now + startOffset);
    osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), now + startOffset + duration);
    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };
  // خطوات جري سريعة رايح جاي
  const patter = (start: number, count: number) => {
    for (let i = 0; i < count; i++) {
      tone(i % 2 ? 340 : 260, 150, start + i * 0.055, 0.045, 0.028, "triangle");
    }
  };

  patter(0.14, 9); // الجري ناحية الخصم
  if (kind === "mouse-attack") {
    tone(720, 1500, 0.55, 0.16, 0.035); // المطرقة بتترفع
    tone(420, 70, 0.85, 0.22, 0.11); // خبطة المطرقة «بونك»
    tone(1250, 1250, 0.85, 0.07, 0.045, "square");
    tone(900, 1500, 0.98, 0.14, 0.03); // نطة الفرحة
  } else {
    tone(300, 900, 0.62, 0.18, 0.035, "sawtooth"); // مخلب مشرط بيترفع
    tone(180, 520, 0.85, 0.2, 0.075); // «بوينج» الفأر المتمطط
    tone(520, 240, 1.02, 0.18, 0.05);
    tone(660, 880, 1.14, 0.1, 0.03, "triangle"); // ضحكة مشرط
    tone(880, 660, 1.24, 0.1, 0.03, "triangle");
  }
  patter(1.08, 8); // الجري راجع
  tone(1400, 500, 1.5, 0.16, 0.032); // صفارة فرامل الانزلاق
}

/**
 * Play a static audio file (for example a pre-generated times-table clip) with Web Audio pre-roll.
 * Stops any current speech first. Calls onError instead of onEnd if the file
 * cannot be played, so the caller can fall back.
 */
export function playStaticAudio(
  url: string,
  options?: { onEnd?: () => void; onError?: () => void }
) {
  primeAudioContextSync();

  stopSpeaking();
  const reqId = speakRequestId;

  if (typeof window === "undefined") {
    options?.onError?.();
    return;
  }

  const fallbackHtmlAudio = () => {
    if (reqId !== speakRequestId) return;
    const audio = new Audio(url);
    audio.preload = "auto";
    activeAudio = audio;

    let settled = false;
    const settle = (errored: boolean) => {
      if (settled || reqId !== speakRequestId) return;
      settled = true;
      if (activeTimer) {
        clearTimeout(activeTimer);
        activeTimer = null;
      }
      if (activeAudio === audio) activeAudio = null;
      if (errored) options?.onError?.();
      else options?.onEnd?.();
    };

    audio.onended = () => settle(false);
    audio.onerror = () => settle(true);
    void audio
      .play()
      .then(() => {
        if (reqId !== speakRequestId) return;
        const attachSafety = () => {
          if (reqId !== speakRequestId || settled) return;
          const ms =
            Number.isFinite(audio.duration) && audio.duration > 0
              ? Math.min(8000, Math.round(audio.duration * 1000) + 400)
              : 8000;
          if (activeTimer) clearTimeout(activeTimer);
          activeTimer = setTimeout(() => {
            activeTimer = null;
            settle(false);
          }, ms);
        };
        if (Number.isFinite(audio.duration) && audio.duration > 0) attachSafety();
        else audio.onloadedmetadata = attachSafety;
      })
      .catch(() => settle(true));
  };

  void (async () => {
    const bytes = await fetchAudioBytes(url, `static:${url}`);
    if (reqId !== speakRequestId) return;

    if (bytes) {
      const played = await playAudioBytesNoClip(bytes, reqId, {
        playbackRate: 1.0,
        onEnd: options?.onEnd,
      });
      if (reqId !== speakRequestId || played) return;
    }

    fallbackHtmlAudio();
  })();
}
