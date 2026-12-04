"use client";

let cachedVoices: SpeechSynthesisVoice[] = [];
let activeAudio: HTMLAudioElement | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeTimer: ReturnType<typeof setTimeout> | null = null;
let speakRequestId = 0;

// In-memory client cache: `${accent}:${text}` -> object URL or null if unavailable
const audioUrlCache = new Map<string, string | null>();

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

  // Prefer localService voices first so Windows/desktop doesn't clip the start while buffering cloud TTS
  const localPool = langPool.filter((v) => v.localService);
  const pool = localPool.length > 0 ? localPool : langPool;

  const preferredKeywords = ["natural", "aria", "jenny", "samantha", "daniel", "zira", "david", "mark", "google"];
  for (const kw of preferredKeywords) {
    const found = pool.find((v) => v.name.toLowerCase().includes(kw));
    if (found) return found;
  }

  return pool[0] || null;
}

let audioCtx: AudioContext | null = null;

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

/**
 * Plays a 500ms silent buffer so Windows/Bluetooth/HDMI audio hardware stays continuously
 * awake across the first 150ms pre-roll AND the exact start of word playback (zero clipping).
 */
async function wakeAudioHardware(preWaitMs = 150, totalDurationMs = 500): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    const sampleCount = Math.max(1, Math.floor((ctx.sampleRate * totalDurationMs) / 1000));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start();
    await new Promise((r) => setTimeout(r, preWaitMs));
  } catch {
    // Ignore hardware wake failure
  }
}

export function stopSpeaking() {
  if (activeTimer) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  activeUtterance = null;
  if (isTtsSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

async function fetchTtsAudioUrl(
  text: string,
  accent: "en-US" | "en-GB"
): Promise<string | null> {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean || clean.length > 180) return null;

  const cacheKey = `${accent}:${clean.toLowerCase()}`;
  if (audioUrlCache.has(cacheKey)) {
    return audioUrlCache.get(cacheKey) ?? null;
  }

  try {
    const res = await fetch(
      `/api/tts?text=${encodeURIComponent(clean)}&accent=${encodeURIComponent(accent)}`
    );
    if (!res.ok) {
      audioUrlCache.set(cacheKey, null);
      return null;
    }
    const blob = await res.blob();
    if (blob.size < 512) {
      audioUrlCache.set(cacheKey, null);
      return null;
    }
    const url = URL.createObjectURL(blob);
    audioUrlCache.set(cacheKey, url);
    return url;
  } catch {
    return null;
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
    options?.onEnd?.();
  };
  utterance.onerror = () => {
    if (activeUtterance === utterance) activeUtterance = null;
    options?.onEnd?.();
  };

  wakeAudioHardware(150, 500).catch(() => {});
  activeTimer = setTimeout(() => {
    activeTimer = null;
    if (reqId !== speakRequestId) {
      options?.onEnd?.();
      return;
    }
    try {
      synth.resume();
    } catch {
      // ignore
    }
    activeUtterance = utterance;
    synth.speak(utterance);
  }, 150);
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
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) {
    options?.onEnd?.();
    return;
  }

  const reqId = ++speakRequestId;
  stopSpeaking();

  const accent = options?.accent || "en-US";

  if (clean.length <= 180) {
    void (async () => {
      const mp3Url = await fetchTtsAudioUrl(clean, accent);
      if (reqId !== speakRequestId) return;

      if (mp3Url) {
        await wakeAudioHardware(150, 500);
        if (reqId !== speakRequestId) return;

        try {
          const audio = new Audio(mp3Url);
          activeAudio = audio;
          audio.playbackRate = options?.slow ? 0.72 : 1.0;
          if ("preservesPitch" in audio) {
            (audio as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = true;
          }

          audio.onplay = () => {
            if (reqId === speakRequestId) options?.onStart?.();
          };
          audio.onended = () => {
            if (activeAudio === audio) activeAudio = null;
            options?.onEnd?.();
          };
          audio.onerror = () => {
            if (activeAudio === audio) activeAudio = null;
            if (reqId === speakRequestId) {
              speakWithWebSpeech(clean, reqId, options);
            }
          };

          await audio.play();
          return;
        } catch {
          activeAudio = null;
        }
      }

      if (reqId === speakRequestId) {
        speakWithWebSpeech(clean, reqId, options);
      }
    })();
    return;
  }

  speakWithWebSpeech(clean, reqId, options);
}

export function playFeedbackSound(
  type: "correct" | "wrong" | "complete" | "tap",
  enabled = true
) {
  if (!enabled) return;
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
 * Play a static audio file (for example a pre-generated times-table clip).
 * Stops any current speech first. Calls onError instead of onEnd if the file
 * cannot be played, so the caller can fall back.
 */
export function playStaticAudio(
  url: string,
  options?: { onEnd?: () => void; onError?: () => void }
) {
  const reqId = ++speakRequestId;
  stopSpeaking();

  if (typeof window === "undefined") {
    options?.onError?.();
    return;
  }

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
}
