"use client";

import { speakEnglish, stopSpeaking } from "./tts";

let activeArabicUtterance: SpeechSynthesisUtterance | null = null;
let cachedArabicVoice: SpeechSynthesisVoice | null | undefined;

function pickArabicVoiceFromList(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const arSa = voices.find((v) => /^ar[-_]sa$/i.test(v.lang)) ||
    voices.find((v) => /^ar[-_]sa/i.test(v.lang));
  if (arSa) return arSa;
  const anyAr = voices.find((v) => /^ar(?:$|[-_])/i.test(v.lang));
  return anyAr || null;
}

/**
 * Resolve an installed Arabic SpeechSynthesis voice.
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
  stopSpeaking();
  activeArabicUtterance = null;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

/**
 * Speak Modern Standard Arabic using Web Speech API if and only if an Arabic voice exists.
 * Never falls back to an English voice.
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
  const voice = await detectArabicVoice();
  if (!voice) {
    options?.onEnd?.();
    return { spoken: false, noArabicVoice: true };
  }

  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    options?.onEnd?.();
    return { spoken: false, noArabicVoice: true };
  }

  const synth = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.voice = voice;
  utterance.lang = voice.lang || "ar-SA";
  utterance.rate = options?.rate ?? 0.82;
  utterance.pitch = 1.05;

  utterance.onstart = () => options?.onStart?.();
  utterance.onend = () => {
    if (activeArabicUtterance === utterance) activeArabicUtterance = null;
    options?.onEnd?.();
  };
  utterance.onerror = () => {
    if (activeArabicUtterance === utterance) activeArabicUtterance = null;
    options?.onEnd?.();
  };

  activeArabicUtterance = utterance;
  try {
    synth.resume();
  } catch {
    // ignore
  }
  synth.speak(utterance);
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
