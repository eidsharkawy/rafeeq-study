"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ShieldCheck, ArrowLeftRight, EyeOff, Copy, Scissors, RotateCcw, BookX } from "lucide-react";

interface Report {
  days: number;
  counts: { moved: number; quarantined: number; duplicates: number; ranges: number; restored: number; fact_wrong?: number; fact_unsupported?: number };
  recent: Array<{ id: number; action: string; item_type: string; snippet: string; reason: string; from: string; to: string }>;
  quarantine: Array<{ id: string; item_type: string; snippet: string; reason: string; detail: string; folder: string }>;
  pending: number;
}

const TYPE_AR: Record<string, string> = { questions: "سؤال", study_cards: "بطاقة", vocab_words: "كلمة", lesson_sources: "مصدر", lesson_summaries: "ملخص" };
const REASON_AR: Record<string, string> = {
  wrong_answer: "إجابة غلط",
  off_topic: "خارج المنهج",
  uncertain: "مش متأكدين",
  broken: "ناقص/تالف",
  duplicate: "مكرر",
  fact_wrong: "معلومة مخالفة للكتاب",
};

/** Small glance for the parent: what the automatic content check fixed. Not a full review. */
export function VerifyReport({ childId }: { childId: string }) {
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    fetch(`/api/verify/report?childId=${encodeURIComponent(childId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setReport(d.report || null))
      .catch(() => setReport(null));
  }, [childId]);

  useEffect(load, [load]);

  async function restore(id: string) {
    setBusy(id);
    await fetch("/api/verify/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => null);
    setBusy("");
    load();
  }

  async function runNow() {
    setBusy("run");
    await fetch("/api/verify/run", { method: "POST" }).catch(() => null);
    setBusy("");
    load();
  }

  if (!report) return null;
  const c = report.counts;
  const tiles = [
    { label: "اتنقل لوحدته الصح", n: c.moved, icon: ArrowLeftRight, color: "#2457A7" },
    { label: "مخفي للمراجعة", n: c.quarantined, icon: EyeOff, color: "#C44A20" },
    { label: "مكرر اتشال", n: c.duplicates, icon: Copy, color: "#5C6370" },
    { label: "حدود صفحات اتظبطت", n: c.ranges, icon: Scissors, color: "#146B5E" },
    { label: "مخالف لصفحة الكتاب", n: c.fact_wrong || 0, icon: BookX, color: "#C93B3B" },
  ];
  const factQ = report.quarantine.filter((q) => q.reason === "fact_wrong");
  const otherQ = report.quarantine.filter((q) => q.reason !== "fact_wrong");
  const shownQ = [...factQ.slice(0, 8), ...otherQ.slice(0, 6)];

  return (
    <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4" data-testid="verify-report">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#146B5E]" />
          الفحص التلقائي للمحتوى
          <span className="text-xs font-bold text-[#5C6370]">(آخر {report.days} يوم)</span>
        </h3>
        {report.pending > 0 && (
          <button
            onClick={runNow}
            disabled={busy === "run"}
            className="text-xs font-extrabold px-3 min-h-[44px] rounded-xl border border-[#146B5E] text-[#146B5E] disabled:opacity-50"
          >
            {busy === "run" ? "بيفحص..." : `افحص ${report.pending} عنصر دلوقتي`}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border border-[#E4D9C8] bg-[#FFFDF9] p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#5C6370]">
              <t.icon className="w-4 h-4" style={{ color: t.color }} />
              <span>{t.label}</span>
            </div>
            <div className="text-2xl font-extrabold mt-1" style={{ color: t.color }}>
              {t.n}
            </div>
          </div>
        ))}
      </div>

      {report.quarantine.length > 0 && (
        <div className="space-y-2">
          <div className="text-sm font-extrabold text-[#1F242B]">مخفي عن الطالب لحد ما تراجعه</div>
          <ul className="space-y-1.5">
            {shownQ.map((q) => (
              <li
                key={q.id}
                className={`flex items-start justify-between gap-2 rounded-xl px-3 py-2 text-sm ${
                  q.reason === "fact_wrong" ? "bg-[#C93B3B]/8 border border-[#C93B3B]/25" : "bg-[#F2EADB]/60"
                }`}
                data-reason={q.reason}
              >
                <div className="min-w-0">
                  <div className={`font-bold text-[#1F242B] ${q.reason === "fact_wrong" ? "" : "truncate"}`}>
                    {TYPE_AR[q.item_type] || ""}: {q.snippet}
                  </div>
                  <div className={`text-xs ${q.reason === "fact_wrong" ? "text-[#C93B3B] font-bold" : "text-[#5C6370]"}`}>
                    {REASON_AR[q.reason] || q.reason}
                    {q.detail ? ` — ${q.detail}` : ""} · {q.folder}
                  </div>
                </div>
                <button
                  onClick={() => restore(q.id)}
                  disabled={busy === q.id}
                  className="shrink-0 inline-flex items-center gap-1 min-h-[44px] px-2 -my-2 text-xs font-extrabold text-[#2457A7] disabled:opacity-50"
                  title="رجّعه للطالب"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> رجّعه
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(c.fact_unsupported || 0) > 0 && (
        <div className="text-xs font-bold text-[#5C6370]">
          {c.fact_unsupported} عنصر مش لاقيين معلومته في صفحة الكتاب (سايبينه ظاهر، بس خد بالك منه).
        </div>
      )}

      {report.recent.filter((r) => r.action === "moved").length > 0 && (
        <div className="space-y-1">
          <div className="text-sm font-extrabold text-[#1F242B]">آخر النقل</div>
          <ul className="text-xs text-[#5C6370] space-y-1">
            {report.recent
              .filter((r) => r.action === "moved")
              .slice(0, 5)
              .map((r) => (
                <li key={r.id} className="truncate">
                  {TYPE_AR[r.item_type] || ""} «{r.snippet.slice(0, 50)}» : {r.from} ← {r.to}
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}
