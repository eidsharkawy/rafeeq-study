"use client";

import { useCallback, useEffect, useState } from "react";
import { playStaticAudio } from "./tts";
import { factAudioSrc, factSpeech, type Fact } from "./times-content";
import type { TimesState } from "./times-tables";

export async function timesPost<T = Record<string, unknown>>(
  body: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const res = await fetch("/api/times-tables", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  return { ok: res.ok, status: res.status, data };
}

export function useTimesState(enabled: boolean) {
  const [state, setState] = useState<TimesState | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(enabled);

  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await fetch("/api/times-tables", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تحميل جدول الضرب");
      setState(data.state);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحميل جدول الضرب");
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { state, setState, error, loading, reload };
}

/** Arabic browser TTS only. If the device has no Arabic voice, stay silent — never speak English. */
function speakArabicFallback(text: string, onEnd: () => void) {
  try {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const voices = window.speechSynthesis.getVoices();
      const ar = voices.find((v) => {
        const lang = (v.lang || "").toLowerCase().replace("_", "-");
        return lang === "ar" || lang.startsWith("ar-");
      });
      if (ar) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.voice = ar;
        u.lang = ar.lang || "ar-EG";
        u.rate = 0.9;
        u.onend = onEnd;
        u.onerror = onEnd;
        window.speechSynthesis.speak(u);
        return;
      }
    }
  } catch {
    // stay silent rather than speaking English
  }
  onEnd();
}

/** Play the pre-generated Arabic clip for a fact. Arabic browser TTS is a last resort; never English. */
export function speakFact(fact: Fact, onEnd?: () => void) {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    onEnd?.();
  };
  const timer = setTimeout(finish, 8000);
  const end = () => {
    clearTimeout(timer);
    finish();
  };
  if (typeof window === "undefined") {
    end();
    return;
  }
  playStaticAudio(factAudioSrc(fact), {
    onEnd: end,
    onError: () => speakArabicFallback(factSpeech(fact), end),
  });
}
