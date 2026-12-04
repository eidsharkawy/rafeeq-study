"use client";

import { useCallback, useEffect, useState } from "react";
import { speakEnglish } from "./tts";
import { factSpeech, factSpeechEnglish, type Fact } from "./times-content";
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

/** Say a fact in Arabic when the device has an Arabic voice, otherwise fall back to the English TTS. */
export function speakFact(fact: Fact, onEnd?: () => void) {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    onEnd?.();
  };
  const timer = setTimeout(finish, 4500);
  const end = () => {
    clearTimeout(timer);
    finish();
  };
  try {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const ar = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("ar"));
      if (ar) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(factSpeech(fact));
        u.voice = ar;
        u.lang = ar.lang;
        u.rate = 0.9;
        u.onend = end;
        u.onerror = end;
        window.speechSynthesis.speak(u);
        return;
      }
    }
  } catch {
    // fall through to English
  }
  speakEnglish(factSpeechEnglish(fact), { onEnd: end });
}
