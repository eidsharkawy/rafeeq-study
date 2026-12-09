"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Calculator, Home, Lightbulb } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { NewBadge } from "@/components/NewBadge";
import { RafiqFace } from "@/components/learn/RafiqFace";

interface State {
  friday: boolean; kindLabel?: string; text?: string; hint?: string; unit?: string;
  attempts?: number; solved?: boolean; answer?: number; explanation?: string;
}

/** مسألة اليوم من الحياة: مشتريات/وقت/مسافة على مستوى الطفل، واحدة كل يوم. */
function Inner() {
  const { activeChild } = useApp();
  const [state, setState] = useState<State | null>(null);
  const [value, setValue] = useState("");
  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/learn/ten-more?view=daily-math", { cache: "no-store" }).then((r) => r.json())
      .then(setState).catch(() => setState({ friday: false }));
  }, [activeChild?.id]);

  async function submit() {
    if (!value.trim() || busy) return;
    setBusy(true);
    const res = await fetch("/api/learn/ten-more", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "daily-math", answer: Number(value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))) }),
    }).catch(() => null);
    const j = res?.ok ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!j) { setFeedback("حصلت مشكلة، جرّب تاني"); return; }
    setFeedback(j.correct ? "صح! برافو عليك 🎉" : j.explanation ? "مش دي الإجابة — بص على الحل تحت" : "مش دي، جرّب تاني وركّز في التلميح");
    setState((s) => s ? { ...s, attempts: j.attempts, solved: j.solved, answer: j.answer, explanation: j.explanation } : s);
  }

  if (!state) return <div className="max-w-2xl mx-auto h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  if (state.friday) return (
    <div className="max-w-2xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-3">
      <RafiqFace mood="happy" feedback={false} className="w-20 mx-auto" />
      <div className="font-extrabold text-xl">الجمعة إجازة 🌴</div>
      <p className="text-sm font-bold text-[#5C6370]">مسألة جديدة بكرة السبت.</p>
      <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"><Home className="w-4 h-4" aria-hidden="true" /> مذاكرتي</Link>
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-2">
        <Calculator className="w-10 h-10 text-[#2457A7] mx-auto" aria-hidden="true" />
        <h1 className="text-2xl sm:text-3xl font-extrabold flex flex-wrap items-center justify-center gap-2">
          مسألة اليوم من الحياة <NewBadge featureId="daily-math" />
        </h1>
        <p className="text-sm font-bold text-[#5C6370]">مسألة {state.kindLabel} واحدة كل يوم على قد مستواك</p>
      </section>
      <section className="tactile-card rounded-3xl p-6 space-y-4" data-testid="daily-math-problem">
        <p className="text-xl sm:text-2xl font-extrabold leading-relaxed text-[#1F242B]">{state.text}</p>
        {state.solved ? (
          <div className="space-y-2 text-center">
            <RafiqFace mood="happy" feedback={false} className="w-20 mx-auto" />
            <div className="font-extrabold text-[#146B5E] text-lg">خلصتها النهارده ✅ الإجابة: {state.answer} {state.unit}</div>
            {state.explanation && <p className="text-sm font-bold text-[#5C6370]">{state.explanation}</p>}
            <p className="text-xs font-bold text-[#5C6370]">مسألة جديدة بكرة.</p>
          </div>
        ) : (
          <>
            <div className="flex gap-2">
              <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal"
                placeholder={`إجابتك (${state.unit})`} aria-label="إجابتك"
                onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
                className="flex-1 min-w-0 rounded-2xl border-2 border-[#E4D9C8] p-3.5 font-extrabold text-lg text-center" />
              <button type="button" onClick={() => void submit()} disabled={busy}
                className="tactile-btn tactile-btn-teal px-6 rounded-2xl font-extrabold min-h-[52px] disabled:opacity-60">اتأكد</button>
            </div>
            <button type="button" onClick={() => setShowHint((v) => !v)}
              className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#2457A7] hover:underline min-h-[44px]">
              <Lightbulb className="w-4 h-4" aria-hidden="true" /> {showHint ? state.hint : "عايز تلميح؟"}
            </button>
            {feedback && <div className="font-extrabold text-[#1F242B]">{feedback}</div>}
            {state.explanation && !state.solved && (
              <div className="rounded-2xl bg-[#F2EADB] p-4 text-sm font-bold text-[#5C6370]">
                الحل: {state.explanation} — بكرة مسألة جديدة، ركّز فيها.
              </div>
            )}
            {(state.attempts ?? 0) > 0 && <div className="text-xs font-bold text-[#5C6370]">محاولاتك: {state.attempts}</div>}
          </>
        )}
      </section>
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
