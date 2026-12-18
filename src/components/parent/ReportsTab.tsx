"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Flag, Loader2, RefreshCw, Send, XCircle } from "lucide-react";
import {
  REPORT_ITEM_LABELS,
  REPORT_REASON_LABELS,
  REPORT_STATUS_LABELS,
  type ContentReport,
  type ReportStatus,
} from "@/lib/content-reports-core";

interface Payload {
  githubConfigured: boolean;
  counts: Record<string, number>;
  reports: ContentReport[];
}

const FILTERS: Array<{ key: string; label: string }> = [
  { key: "all", label: "الكل" },
  { key: "new", label: "جديد" },
  { key: "open", label: "مفتوح" },
  { key: "fixed", label: "تم الإصلاح" },
  { key: "dismissed", label: "مرفوض" },
];

const STATUS_STYLE: Record<ReportStatus, string> = {
  new: "bg-[#E6A817]/20 text-[#9A6B16]",
  open: "bg-[#2457A7]/12 text-[#2457A7]",
  fixed: "bg-[#146B5E]/15 text-[#146B5E]",
  dismissed: "bg-[#5C6370]/15 text-[#5C6370]",
};

function when(iso: string): string {
  try {
    return new Date(iso).toLocaleString("ar-EG", { timeZone: "Asia/Riyadh", dateStyle: "short", timeStyle: "short" });
  } catch {
    return iso;
  }
}

/** Owner-only list of "report a mistake" submissions with their GitHub issue. */
export function ReportsTab() {
  const [data, setData] = useState<Payload | null>(null);
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [loadError, setLoadError] = useState("");

  const fetchReports = useCallback(
    async (sync = false): Promise<Payload> => {
      const res = await fetch(`/api/content-reports?status=${filter}${sync ? "&sync=1" : ""}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      return (await res.json()) as Payload;
    },
    [filter]
  );

  const load = useCallback(
    async (sync = false) => {
      try {
        setData(await fetchReports(sync));
        setLoadError("");
      } catch {
        setLoadError("تعذر تحميل البلاغات");
      }
    },
    [fetchReports]
  );

  useEffect(() => {
    let alive = true;
    fetchReports()
      .then((payload) => {
        if (!alive) return;
        setData(payload);
        setLoadError("");
      })
      .catch(() => {
        if (alive) setLoadError("تعذر تحميل البلاغات");
      });
    return () => {
      alive = false;
    };
  }, [fetchReports]);

  const act = async (key: string, fn: () => Promise<Response>) => {
    setBusy(key);
    setMsg("");
    try {
      const res = await fn();
      const json = (await res.json().catch(() => ({}))) as { error?: string; sent?: number };
      if (!res.ok) setMsg(json.error || "فشلت العملية");
      else if (typeof json.sent === "number") setMsg(`اتبعت ${json.sent} بلاغ على GitHub`);
      await load();
    } finally {
      setBusy("");
    }
  };

  const pending = data ? data.reports.filter((r) => !r.github_issue_number && r.status === "new").length : 0;

  return (
    <div className="space-y-4" data-testid="reports-tab">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
            <Flag className="w-5 h-5 text-[#C44A20]" />
            <span>بلاغات الأخطاء</span>
          </h2>
          <p className="text-xs text-[#5C6370] mt-1">بلاغات الطلاب عن أسئلة وبطاقات وكلمات وملخصات فيها غلط.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => load(true)}
            className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>تحديث الحالات</span>
          </button>
          {data?.githubConfigured && pending > 0 && (
            <button
              type="button"
              disabled={busy === "all"}
              onClick={() => act("all", () => fetch("/api/content-reports", { method: "PUT" }))}
              className="tactile-btn tactile-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busy === "all" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>ابعت المعلّق ({pending}) على GitHub</span>
            </button>
          )}
        </div>
      </div>

      {data && !data.githubConfigured && (
        <div className="rounded-2xl bg-[#E6A817]/15 border border-[#E6A817]/40 p-3 text-sm font-bold text-[#7A5410]" data-testid="reports-no-github">
          ربط GitHub مش مفعّل (GITHUB_REPORTS_TOKEN / GITHUB_REPORTS_REPO). البلاغات بتتحفظ هنا بس لحد ما يتضبط.
        </div>
      )}
      {msg && <div className="rounded-xl bg-[#F2EADB] p-3 text-sm font-bold text-[#1F242B]">{msg}</div>}
      {loadError && <div className="text-sm font-bold text-[#B42318]">{loadError}</div>}

      <div className="flex flex-wrap gap-1.5 bg-[#F2EADB] p-1.5 rounded-2xl border border-[#E4D9C8] w-fit">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              filter === f.key ? "bg-[#FFFDF9] text-[#1F242B] shadow-xs" : "text-[#5C6370] hover:text-[#1F242B]"
            }`}
          >
            {f.label}
            {f.key !== "all" && data?.counts[f.key] ? ` (${data.counts[f.key]})` : ""}
          </button>
        ))}
      </div>

      {!data && !loadError && <div className="h-24 bg-[#F2EADB] rounded-2xl animate-pulse" />}
      {data && data.reports.length === 0 && (
        <div className="tactile-card rounded-2xl p-6 text-center text-sm font-bold text-[#5C6370]">مفيش بلاغات.</div>
      )}

      <ul className="space-y-3">
        {data?.reports.map((r) => (
          <li key={r.id} className="tactile-card rounded-2xl p-4 space-y-2" data-testid="report-row">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${STATUS_STYLE[r.status]}`}>
                  {REPORT_STATUS_LABELS[r.status]}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[#F2EADB] text-xs font-bold text-[#1F242B]">
                  {REPORT_ITEM_LABELS[r.item_type]} · {REPORT_REASON_LABELS[r.reason]}
                </span>
              </div>
              <span className="text-xs text-[#5C6370]">{when(r.created_at)}</span>
            </div>
            <pre className="whitespace-pre-wrap text-sm text-[#1F242B] bg-[#F2EADB]/60 rounded-xl p-3 font-sans leading-relaxed max-h-40 overflow-y-auto">
              {r.item_snapshot.slice(0, 600)}
            </pre>
            {r.text && (
              <p className="text-sm text-[#1F242B]">
                <span className="font-extrabold">ملاحظة الطالب: </span>
                {r.text}
              </p>
            )}
            {r.has_audio && (
              <audio controls preload="none" src={`/api/content-reports/${r.id}/audio`} className="h-10 w-full max-w-sm" />
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {r.github_issue_url ? (
                <a
                  href={r.github_issue_url}
                  target="_blank"
                  rel="noreferrer"
                  className="tactile-btn tactile-btn-soft min-h-[40px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 text-[#2457A7]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Issue #{r.github_issue_number}</span>
                </a>
              ) : (
                data.githubConfigured && (
                  <button
                    type="button"
                    disabled={busy === r.id}
                    onClick={() =>
                      act(r.id, () =>
                        fetch(`/api/content-reports/${r.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ retry: true }),
                        })
                      )
                    }
                    className="tactile-btn tactile-btn-soft min-h-[40px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>ابعته على GitHub</span>
                  </button>
                )
              )}
              {r.github_error && !r.github_issue_number && (
                <span className="text-xs font-bold text-[#B42318]">آخر محاولة: {r.github_error}</span>
              )}
              {(["fixed", "dismissed"] as ReportStatus[])
                .filter((s) => s !== r.status)
                .map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={busy === `${r.id}:${s}`}
                    onClick={() =>
                      act(`${r.id}:${s}`, () =>
                        fetch(`/api/content-reports/${r.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ status: s }),
                        })
                      )
                    }
                    className="tactile-btn tactile-btn-soft min-h-[40px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {s === "fixed" ? <CheckCircle2 className="w-3.5 h-3.5 text-[#146B5E]" /> : <XCircle className="w-3.5 h-3.5" />}
                    <span>{s === "fixed" ? "تم الإصلاح" : "رفض"}</span>
                  </button>
                ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
