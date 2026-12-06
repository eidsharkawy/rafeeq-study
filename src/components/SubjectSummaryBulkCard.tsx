"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Sparkles } from "lucide-react";
import type { BulkSummaryStatus } from "@/lib/summary-queue";

export function SubjectSummaryBulkCard({
  folderId,
  childId,
  title,
  compact = false,
}: {
  folderId?: string;
  childId?: string;
  title?: string;
  compact?: boolean;
}) {
  const [status, setStatus] = useState<BulkSummaryStatus | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");

  const endpoint = folderId
    ? `/api/folders/${encodeURIComponent(folderId)}/summary/bulk`
    : `/api/summaries/bulk${childId ? `?childId=${encodeURIComponent(childId)}` : ""}`;

  const load = useCallback(async () => {
    try {
      const res = await fetch(endpoint, { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as BulkSummaryStatus;
      setStatus(json);
    } catch {
      // stay quiet if endpoint unavailable
    }
  }, [endpoint]);

  useEffect(() => {
    setStatus(null);
    setActionError("");
    void load();
  }, [load]);

  useEffect(() => {
    if (!status || (!status.running && status.pending === 0)) return;
    const t = setInterval(() => {
      void load();
    }, 5000);
    return () => clearInterval(t);
  }, [status, load]);

  if (!status || status.total === 0) return null;

  const startBulk = async () => {
    setSubmitting(true);
    setActionError("");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: folderId ? undefined : JSON.stringify({ childId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "تعذر بدء توليد الملخصات");
      }
      if (json.status) {
        setStatus(json.status as BulkSummaryStatus);
      }
      void load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "تعذر بدء توليد الملخصات");
    } finally {
      setSubmitting(false);
    }
  };

  const heading =
    title ||
    (folderId ? "اشرح لي الدرس — دروس هذه المادة" : "اشرح لي الدرس — لكل المواد");

  const activeWork = status.running || status.pending > 0;

  return (
    <section
      className={`${compact ? "p-4" : "mb-6 p-5 sm:p-6"} tactile-card rounded-3xl space-y-3`}
      data-testid="summary-bulk-card"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2457A7]/12 text-[#2457A7] text-xs font-extrabold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>ملخصات الشرح والصوت</span>
          </div>
          <h3 className="text-base sm:text-lg font-extrabold text-[#1F242B]">
            {heading}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3.5 py-1.5 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] text-xs font-extrabold text-[#1F242B]">
            {status.ready} من {status.total} درس جاهز
          </span>

          {status.missingEligible > 0 && (
            <button
              type="button"
              onClick={startBulk}
              disabled={submitting}
              className="tactile-btn tactile-btn-primary min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                ولّد «اشرح لي الدرس» لـ {status.missingEligible} درس
              </span>
            </button>
          )}

          {status.missingEligible === 0 && !activeWork && status.ready > 0 && (
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#146B5E]/12 text-[#146B5E] text-xs font-extrabold">
              <CheckCircle2 className="w-4 h-4" />
              <span>كل الدروس الجاهزة مشروحة</span>
            </span>
          )}
        </div>
      </div>

      {!folderId && status.bySubject.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {status.bySubject.map((sub) => {
            const complete = sub.ready === sub.total;
            return (
              <span
                key={sub.kind}
                className={`px-3 py-1 rounded-xl border text-xs font-extrabold ${
                  complete
                    ? "bg-[#146B5E]/10 border-[#146B5E]/30 text-[#146B5E]"
                    : "bg-[#FAF6EE] border-[#E4D9C8] text-[#1F242B]"
                }`}
              >
                {sub.label}: {sub.ready}/{sub.total}
              </span>
            );
          })}
        </div>
      )}

      {activeWork && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] px-3.5 py-2.5 text-xs sm:text-sm font-bold text-[#2457A7]"
        >
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>
            جاري توليد الشرح والصوت في الخلفية... جاهز {status.ready}/{status.total}
            {status.pending > 0 ? ` (في الانتظار ${status.pending})` : ""}
          </span>
        </div>
      )}

      {(actionError || status.lastError) && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FEF3C7] border border-[#F59E0B]/40 px-3.5 py-2 text-xs font-bold text-[#92400E]"
        >
          {actionError || status.lastError}
        </div>
      )}
    </section>
  );
}
