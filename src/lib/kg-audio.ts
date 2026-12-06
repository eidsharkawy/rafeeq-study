"use client";

import {
  ensureAudioHardwareWarm,
  speakArabicAudio,
  speakEnglish,
  stopSpeaking,
} from "./tts";

let activeArabicUtterance: SpeechSynthesisUtterance | null = null;
let activeArabicTimer: ReturnType<typeof setTimeout> | null = null;
let cachedArabicVoice: SpeechSynthesisVoice | null | undefined;
let arabicReqId = 0;

function pickArabicVoiceFromList(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const arEg =
    voices.find((v) => /^ar[-_]eg$/i.test(v.lang)) ||
    voices.find((v) => /^ar[-_]eg/i.test(v.lang));
  if (arEg) return arEg;
  const arSa =
    voices.find((v) => /^ar[-_]sa$/i.test(v.lang)) ||
    voices.find((v) => /^ar[-_]sa/i.test(v.lang));
  if (arSa) return arSa;
  const anyAr = voices.find((v) => /^ar(?:$|[-_])/i.test(v.lang));
  return anyAr || null;
}

/**
 * Resolve an installed Arabic SpeechSynthesis voice (used as offline fallback).
 * Waits briefly for `voiceschanged` because Android/Chrome loads voices asynchronously.
 * Never falls back to English.
 */
export async function detectArabicVoice(): Promise<SpeechSynthesisVoice | null> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  const synth = window.speechSynthesis;
  const immediate = pickArabicVoiceFromList(synth.getVoices());
  if (immediate) {
    cachedArabicVoice = immediate;
    return immediate;
  }
  if (synth.getVoices().length > 0 && cachedArabicVoice === null) {
    return null;
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (typeof synth.removeEventListener === "function") {
        synth.removeEventListener("voiceschanged", onVoices);
      }
      clearTimeout(timer);
      const picked = pickArabicVoiceFromList(synth.getVoices());
      cachedArabicVoice = picked;
      resolve(picked);
    };
    const onVoices = () => {
      const picked = pickArabicVoiceFromList(synth.getVoices());
      if (picked || synth.getVoices().length > 0) {
        finish();
      }
    };
    const timer = setTimeout(finish, 600);
    if (typeof synth.addEventListener === "function") {
      synth.addEventListener("voiceschanged", onVoices);
    }
  });
}

export function stopKgAudio() {
  arabicReqId += 1;
  if (activeArabicTimer) {
    clearTimeout(activeArabicTimer);
    activeArabicTimer = null;
  }
  stopSpeaking();
  if (activeArabicUtterance) {
    activeArabicUtterance.onstart = null;
    activeArabicUtterance.onend = null;
    activeArabicUtterance.onerror = null;
    activeArabicUtterance = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

/**
 * Speak Arabic using natural Egyptian Arabic neural TTS (`/api/tts?accent=ar-EG`)
 * played through the anti-clipping Web Audio pipeline, falling back to browser Arabic
 * SpeechSynthesis only if the server endpoint is unavailable. Never falls back to English.
 */
export async function speakArabic(
  text: string,
  options?: { rate?: number; enabled?: boolean; onStart?: () => void; onEnd?: () => void }
): Promise<{ spoken: boolean; noArabicVoice: boolean }> {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean || options?.enabled === false) {
    options?.onEnd?.();
    return { spoken: false, noArabicVoice: false };
  }

  stopKgAudio();
  const myReqId = arabicReqId;

  const slow = (options?.rate ?? 0.85) < 0.78;
  const serverRes = await speakArabicAudio(clean, {
    slow,
    onStart: options?.onStart,
    onEnd: options?.onEnd,
  });

  if (myReqId !== arabicReqId || serverRes.cancelled) {
    return { spoken: false, noArabicVoice: false };
  }
  if (serverRes.spoken) {
    return { spoken: true, noArabicVoice: false };
  }

  const voice = await detectArabicVoice();
  if (myReqId !== arabicReqId) {
    return { spoken: false, noArabicVoice: false };
  }
  if (!voice || typeof window === "undefined" || !("speechSynthesis" in window)) {
    options?.onEnd?.();
    return { spoken: false, noArabicVoice: true };
  }

  ensureAudioHardwareWarm();
  const synth = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.voice = voice;
  utterance.lang = voice.lang || "ar-EG";
  utterance.rate = options?.rate ?? 0.85;
  utterance.pitch = 1.02;

  utterance.onstart = () => {
    if (myReqId === arabicReqId) options?.onStart?.();
  };
  utterance.onend = () => {
    if (activeArabicUtterance === utterance) activeArabicUtterance = null;
    if (myReqId === arabicReqId) options?.onEnd?.();
  };
  utterance.onerror = () => {
    if (activeArabicUtterance === utterance) activeArabicUtterance = null;
    if (myReqId === arabicReqId) options?.onEnd?.();
  };

  activeArabicUtterance = utterance;
  activeArabicTimer = setTimeout(() => {
    activeArabicTimer = null;
    if (myReqId !== arabicReqId) return;
    try {
      synth.resume();
    } catch {
      // ignore
    }
    synth.speak(utterance);
  }, 280);

  return { spoken: true, noArabicVoice: false };
}

export function speakEnglishKg(
  text: string,
  options?: {
    accent?: "en-US" | "en-GB";
    slow?: boolean;
    enabled?: boolean;
    onStart?: () => void;
    onEnd?: () => void;
  }
) {
  if (options?.enabled === false) {
    options?.onEnd?.();
    return;
  }
  speakEnglish(text, {
    accent: options?.accent || "en-US",
    slow: options?.slow ?? true,
    onStart: options?.onStart,
    onEnd: options?.onEnd,
  });
}
