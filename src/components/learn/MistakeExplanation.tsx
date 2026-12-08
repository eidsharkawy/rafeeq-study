"use client";

import React, { useEffect, useState } from "react";
import { fallbackExplanation } from "@/lib/explain-mistake-core";
import { RafiqFace } from "./RafiqFace";

/**
 * شرح الغلطة — one simple Arabic sentence under a wrong answer, next to the
 * sad Rafiq. Rendered only after a wrong answer (the parent controls that);
 * the server re-verifies the chosen answer is wrong before explaining.
 * Loading is brief and the box reserves its height so the flow doesn't jump;
 * on any failure it falls back to a safe local sentence (or hides) and the
 * continue button is never blocked.
 */
export function MistakeExplanation({
  kind,
  id,
  chosen,
  direction,
  a,
  b,
  fallbackCorrect,
}: {
  kind: "question" | "word" | "times" | "parent_quiz_question";
  id?: string;
  chosen: string;
  direction?: "en_to_ar" | "ar_to_en";
  a?: number;
  b?: number;
  /** Correct answer already shown on this surface — used only if the fetch fails. */
  fallbackCorrect?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    fetch("/api/learn/explain-mistake", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, id, chosen, direction, a, b }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as { explanation?: string };
        if (!cancelled && json.explanation) setText(json.explanation);
        else if (!cancelled) setFailed(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [kind, id, chosen, direction, a, b]);

  const shown = text ?? (failed && fallbackCorrect ? fallbackExplanation(fallbackCorrect) : null);
  if (failed && !shown) return null;

  return (
    <div
      data-testid="mistake-explanation"
      className="min-h-[64px] rounded-2xl p-4 bg-[#FAF6EE] border border-[#E4D9C8] flex items-start gap-3"
      aria-live="polite"
    >
      <RafiqFace mood="sad" feedback={false} className="w-10 shrink-0 sm:w-12" />
      <div className="space-y-0.5">
        <div className="text-xs font-extrabold text-[#9A6B16]">شرح الغلطة</div>
        {shown ? (
          <p className="text-sm sm:text-base font-bold text-[#1F242B] leading-relaxed">{shown}</p>
        ) : (
          <p className="text-sm font-bold text-[#5C6370] animate-pulse">رفيق بيجهّز الشرح…</p>
        )}
      </div>
    </div>
  );
}
