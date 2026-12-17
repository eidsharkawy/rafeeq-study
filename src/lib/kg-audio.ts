"use client";

import {
  speakArabicAudio,
  speakEnglish,
  stopSpeaking,
} from "./tts";

let arabicReqId = 0;

export function stopKgAudio() {
  arabicReqId += 1;
  stopSpeaking();
}

/**
 * Speak Arabic with the Phonon natural voice (`/api/tts?accent=ar-EG`)
 * through the anti-clipping Web Audio pipeline. If Phonon is unavailable the
 * request stays pending for retry — never a browser robot voice, never English.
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

  // Phonon-only Arabic: pending for retry, never the browser robot voice.
  options?.onEnd?.();
  return { spoken: false, noArabicVoice: true };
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
