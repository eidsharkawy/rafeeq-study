"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, BarChart3, DatabaseBackup, Gauge } from "lucide-react";
import { NewBadge } from "@/components/NewBadge";

interface MonthRow { key: string; label: string; current: number; previous: number; changePct: number | null; suffix: string }
interface Payload {
  perf: {
    slowCount: number;
    errorCount: number;
    slowestRoutes: Array<{ route: string; hits: number; avgMs: number; worstMs: number }>;
    topErrors: Array<{ message: string; route: string; hits: number; lastAt: string }>;
    needsAttention: boolean;
    attentionReason: string;
  };
  backup: { lastLocalBackupAt: string | null; remoteConfigured: boolean; envFilePresent: boolean };
  month: { rows: MonthRow[]; currentLabel: string; previousLabel: string } | null;
}

/**
 * Parent insights: month-vs-month progress (real child data), slow-page /
 * repeated-error monitoring, and automatic-backup status. Read-only.
 */
export function PerfInsightsCard() {
  const [data, setData] = useState<Payload | null>(null);

  useEffect(() => {
    fetch("/api/parent/perf-insights", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, []);

  if (!data) return <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" />;

  const maxVal = (row: MonthRow) => Math.max(row.current, row.previous, 1);
  const lastBackup = data.backup.lastLocalBackupAt
    ? new Date(data.backup.lastLocalBackupAt).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" })
    : null;

  return (
    <div className="space-y-6">
      {data.perf.needsAttention && (
        <div className="rounded-3xl bg-[#FFF1D6] border border-[#E38B1F]/45 px-4 py-3 text-sm font-extrabold text-[#8A4B00] flex items-center gap-2" role="alert">
          <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
          تنبيه أداء: {data.perf.attentionReason} — لو اتكرر، ابعتلنا اسم الصفحة.
        </div>
      )}

      {data.month && (
        <section className="tactile-card rounded-3xl p-4 sm:p-5 space-y-4" data-testid="month-compare">
          <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#2457A7]" aria-hidden="true" />
            مقارنة شهر بشهر
            <NewBadge featureId="month-compare" />
          </h2>
          <p className="text-xs font-bold text-[#5C6370]">{data.month.currentLabel} مقابل {data.month.previousLabel} — من بيانات الطفل الحقيقية.</p>
          <div className="space-y-4">
            {data.month.rows.map((row) => (
              <div key={row.key}>
                <div className="flex items-center justify-between text-sm font-extrabold text-[#1F242B]">
                  <span>{row.label}</span>
                  <span>
                    {row.current}{row.suffix}
                    <span className="text-[#5C6370] font-bold"> / {row.previous}{row.suffix}</span>
                    {row.changePct !== null && (
                      <span className={row.changePct >= 0 ? "text-[#146B5E]" : "text-[#C44A20]"}>
                        {" "}({row.changePct >= 0 ? "+" : ""}{row.changePct}%)
                      </span>
                    )}
                  </span>
                </div>
                <div className="mt-1.5 space-y-1" aria-hidden="true">
                  <div className="h-2.5 rounded-full bg-[#F2EADB] overflow-hidden">
                    <div className="h-full rounded-full bg-[#146B5E]" style={{ width: `${Math.round((row.current / maxVal(row)) * 100)}%` }} />
                  </div>
                  <div className="h-2.5 rounded-full bg-[#F2EADB] overflow-hidden">
                    <div className="h-full rounded-full bg-[#C9BBA3]" style={{ width: `${Math.round((row.previous / maxVal(row)) * 100)}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] font-bold text-[#5C6370]">الشريط الأخضر = الشهر الحالي، والبيج = الشهر اللي فات.</p>
        </section>
      )}

      <section className="tactile-card rounded-3xl p-4 sm:p-5 space-y-3" data-testid="perf-monitor">
        <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2">
          <Gauge className="w-5 h-5 text-[#146B5E]" aria-hidden="true" />
          سرعة البرنامج والأخطاء (آخر 7 أيام)
          <NewBadge featureId="perf-monitor" />
        </h2>
        <p className="text-sm font-bold text-[#5C6370]">
          صفحات بطيئة: {data.perf.slowCount} · أخطاء مسجلة: {data.perf.errorCount}
          {data.perf.slowCount === 0 && data.perf.errorCount === 0 ? " — كله تمام، مفيش بطء ولا أخطاء." : ""}
        </p>
        {data.perf.slowestRoutes.length > 0 && (
          <ul className="text-sm font-bold text-[#1F242B] space-y-1">
            {data.perf.slowestRoutes.map((r) => (
              <li key={r.route} dir="ltr" className="text-left">{r.route} — {r.hits}× · avg {(r.avgMs / 1000).toFixed(1)}s · worst {(r.worstMs / 1000).toFixed(1)}s</li>
            ))}
          </ul>
        )}
        {data.perf.topErrors.length > 0 && (
          <ul className="text-sm font-bold text-[#C44A20] space-y-1">
            {data.perf.topErrors.map((e, i) => (
              <li key={i}>{e.route}: {e.message} ({e.hits}×)</li>
            ))}
          </ul>
        )}
      </section>

      <section className="tactile-card rounded-3xl p-4 sm:p-5 space-y-2" data-testid="backup-status">
        <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2">
          <DatabaseBackup className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" />
          النسخة الاحتياطية التلقائية
          <NewBadge featureId="auto-backup" />
        </h2>
        <p className="text-sm font-bold text-[#5C6370]">
          {lastBackup ? `آخر نسخة يومية على السيرفر: ${lastBackup} (03:30 كل يوم).` : "لسه مفيش نسخة تلقائية مسجلة على السيرفر."}
        </p>
        <p className="text-sm font-bold text-[#5C6370]">
          {data.backup.remoteConfigured
            ? "النسخة الخارجية مفعلة: النسخة بتتبعت بره السيرفر بعد كل نسخة يومية."
            : "النسخة الخارجية لسه مش مفعلة: محتاجة وجهة (سيرفر/مساحة) ومفتاح SSH منك عشان تتبعت بره السيرفر — لحد ما تتفعل، النسخ اليومية شغالة على نفس السيرفر بس."}
        </p>
      </section>
    </div>
  );
}
