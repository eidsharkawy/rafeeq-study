"use client";

import { useCallback, useEffect, useState } from "react";
import { speakArabic } from "./kg-audio";
import { factSpeech, type Fact } from "./times-content";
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
    let alive = true;
    void (async () => {
      if (!enabled) return;
      try {
        const res = await fetch("/api/times-tables", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "تعذر تحميل جدول الضرب");
        if (!alive) return;
        setState(data.state);
        setError("");
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "تعذر تحميل جدول الضرب");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [enabled]);

  return { state, setState, error, loading, reload };
}

/** Speak a fact with the Phonon natural voice (simple Fusha). Pending = retry later, never a robot voice. */
export function speakFact(fact: Fact, onEnd?: () => void) {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    onEnd?.();
  };
  const timer = setTimeout(finish, 15000);
  const end = () => {
    clearTimeout(timer);
    finish();
  };
  if (typeof window === "undefined") {
    end();
    return;
  }
  void speakArabic(factSpeech(fact), { onEnd: end }).then((r) => {
    if (!r.spoken) end();
  }).catch(end);
}
