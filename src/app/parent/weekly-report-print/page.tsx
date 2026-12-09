"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Copy, Printer } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { OnePageReport } from "@/lib/weekly-report-print-core";

/**
 * تقرير ولي أمر أسبوعي — صفحة A4 واحدة لكل طفل (idea 8).
 *
 * الطريقة صراحةً: صفحة طباعة HTML نظيفة، وولي الأمر يطبع أو يختار
 * «حفظ بتنسيق PDF» من نافذة طباعة المتصفح. مش PDF مولّد على السيرفر:
 * pdf-lib ما عندوش تشكيل/اتجاه عربي ولا خط عربي مضمّن في المشروع،
 * فالناتج كان هيبقى حروف مفككة/معكوسة؛ طباعة المتصفح بترسم العربي
 * RTL صح بخطوط التطبيق (نفس نمط الشهادات وأوراق العمل).
 * ?childId=<id>|all &week=current|last|YYYY-MM-DD
 */

function accColor(a: number | null): string {
  if (a === null) return "#5C6370";
  return a >= 85 ? "#146B5E" : a >= 70 ? "#9A6B16" : "#C93B3B";
}

function ReportSheet({ r }: { r: OnePageReport }) {
  const maxMin = Math.max(10, ...r.daily.map((d) => d.minutes));
  return (
    <article className="one-page-report bg-white text-[#1F242B]" dir="rtl" data-testid="one-page-report">
      <header className="flex items-start justify-between gap-3 border-b-2 border-[#E6A817] pb-2">
        <div>
          <div className="text-xs font-extrabold text-[#146B5E]">رفيق المذاكرة — تقرير أسبوعي لولي الأمر</div>
          <h1 className="text-xl font-extrabold">
            {r.child.avatar} {r.child.name}
            {r.child.gradeLevel ? <span className="text-sm font-bold text-[#5C6370]"> • {r.child.gradeLevel}</span> : null}
          </h1>
        </div>
        <div className="text-xs font-bold text-[#5C6370] text-left">
          {r.weekLabel}
          {r.isCurrentWeek ? " (الأسبوع الحالي)" : ""}
        </div>
      </header>

      <section className="grid grid-cols-4 gap-2 mt-3 text-center">
        {[
          { label: "وقت المذاكرة", value: `${r.totals.minutes} دقيقة`, sub: `${r.totals.minutesDelta >= 0 ? "+" : ""}${r.totals.minutesDelta} عن الأسبوع اللي فات` },
          { label: "جلسات", value: String(r.totals.sessions), sub: `${r.totals.activeDays} أيام مذاكرة` },
          {
            label: "دقة الإجابات",
            value: r.totals.accuracy === null ? "—" : `${r.totals.accuracy}٪`,
            sub: r.totals.accuracyDelta === null ? "" : `${r.totals.accuracyDelta >= 0 ? "+" : ""}${r.totals.accuracyDelta}٪ عن الأسبوع اللي فات`,
          },
          {
            label: "أتقن الأسبوع ده",
            value: `${r.mastered.words} كلمة • ${r.mastered.cards} بطاقة`,
            sub: r.mastered.timesTables.length ? `جدول ضرب ${r.mastered.timesTables.join(" و")}` : "",
          },
        ].map((b) => (
          <div key={b.label} className="rounded-xl border border-[#E4D9C8] bg-[#FAF6EE] p-2">
            <div className="text-[10px] font-bold text-[#5C6370]">{b.label}</div>
            <div className="text-base font-extrabold leading-tight">{b.value}</div>
            {b.sub ? <div className="text-[10px] font-bold text-[#5C6370]">{b.sub}</div> : null}
          </div>
        ))}
      </section>

      <section className="mt-3">
        <h2 className="text-sm font-extrabold mb-1">دقائق كل يوم</h2>
        <div className="grid grid-cols-7 gap-1.5 items-end h-16">
          {r.daily.map((d) => (
            <div key={d.day} className="flex flex-col items-center justify-end h-full gap-0.5">
              <span className="text-[10px] font-extrabold">{d.future ? "" : d.minutes}</span>
              <div
                className="w-full rounded-t"
                style={{ height: `${Math.max(d.minutes > 0 ? 12 : 4, (d.minutes / maxMin) * 100)}%`, background: d.future ? "#E4D9C8" : "#2457A7" }}
              />
              <span className="text-[10px] font-bold text-[#5C6370]">{d.weekday}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 mt-3">
        <section>
          <h2 className="text-sm font-extrabold mb-1">المواد (الأضعف الأول)</h2>
          {r.subjects.length === 0 ? (
            <p className="text-xs font-bold text-[#5C6370]">مفيش مذاكرة مسجلة الأسبوع ده.</p>
          ) : (
            <ul className="space-y-1">
              {r.subjects.map((s) => (
                <li key={s.key} className="flex items-center gap-2 text-xs">
                  <span className="font-extrabold w-24 truncate">{s.name}</span>
                  <span className="flex-1 h-2 rounded-full bg-[#EDE3D2] overflow-hidden">
                    <span className="block h-full rounded-full" style={{ width: `${s.accuracy ?? 0}%`, background: accColor(s.accuracy) }} />
                  </span>
                  <span className="font-extrabold w-10 text-left" style={{ color: accColor(s.accuracy) }}>
                    {s.accuracy === null ? "—" : `${s.accuracy}٪`}
                  </span>
                  <span className="text-[#5C6370] font-bold w-14 text-left">{s.minutes} د</span>
                </li>
              ))}
            </ul>
          )}
          {r.weakestUnits.length > 0 && (
            <>
              <h2 className="text-sm font-extrabold mt-2 mb-1">أضعف الوحدات</h2>
              <ul className="text-xs font-bold space-y-0.5">
                {r.weakestUnits.map((u, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span className="truncate">
                      {u.unit} <span className="text-[#5C6370]">({u.subject})</span>
                    </span>
                    <span style={{ color: accColor(u.accuracy) }}>{u.accuracy}٪</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section>
          <h2 className="text-sm font-extrabold mb-1">أهم أخطاء لسه مفتوحة (دفتر الأخطاء)</h2>
          {r.mistakes.length === 0 ? (
            <p className="text-xs font-bold text-[#146B5E]">مفيش أخطاء مفتوحة — أحسنت! 🎉</p>
          ) : (
            <ol className="text-xs space-y-1 list-decimal pr-4">
              {r.mistakes.map((m, i) => (
                <li key={i}>
                  <span className="font-bold">{m.prompt}</span>{" "}
                  <span className="text-[#5C6370]">
                    ({m.subject} • غلط {m.wrongCount} مرة • الصح: {m.correctAnswer})
                  </span>
                </li>
              ))}
            </ol>
          )}
          {r.review.length > 0 && (
            <>
              <h2 className="text-sm font-extrabold mt-2 mb-1">المراجعة المقترحة</h2>
              <ul className="text-xs font-bold space-y-0.5 list-disc pr-4">
                {r.review.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <footer className="mt-3 pt-2 border-t border-[#E4D9C8] text-[10px] font-bold text-[#5C6370]">
        تقرير تلقائي من نشاط الطفل المسجل في «رفيق المذاكرة» — الأسبوع السبت للخميس والجمعة إجازة.
      </footer>
    </article>
  );
}

function PrintBody() {
  const params = useSearchParams();
  const childId = params.get("childId") || "all";
  const week = params.get("week") || "current";
  const [reports, setReports] = useState<OnePageReport[] | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(
      `/api/parent/weekly-report-print?childId=${encodeURIComponent(childId)}&week=${encodeURIComponent(week)}`,
      { cache: "no-store" }
    )
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "تعذر تحميل التقرير");
        return j;
      })
      .then((j) => alive && setReports(j.reports || []))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "تعذر التحميل"));
    return () => {
      alive = false;
    };
  }, [childId, week]);

  if (error) {
    return <div className="tactile-card rounded-3xl p-8 text-center font-bold text-[#C93B3B]">{error}</div>;
  }
  if (!reports) return <div className="h-96 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  if (reports.length === 0) {
    return <div className="tactile-card rounded-3xl p-8 text-center font-bold">مفيش أولاد لعرض تقريرهم.</div>;
  }

  return (
    <div className="space-y-5">
      {/* One-page print rules live with this page (globals.css untouched). */}
      <style>{`
        .one-page-report { border: 1px solid #E4D9C8; border-radius: 16px; padding: 18px; }
        @media print {
          .one-page-report { border: none; border-radius: 0; padding: 0; break-inside: avoid; page-break-inside: avoid; }
          .one-page-report + .one-page-report { break-before: page; page-break-before: always; }
        }
      `}</style>
      <div className="no-print tactile-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/parent" className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-1.5">
          <ArrowRight className="w-4 h-4" /> رجوع للوحة ولي الأمر
        </Link>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard?.writeText(reports.map((r) => r.digest).join("\n\n")).catch(() => {});
              setCopied(true);
            }}
            className="tactile-btn tactile-btn-soft min-h-[48px] px-4 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <Copy className="w-4 h-4" /> {copied ? "اتنسخ الملخص" : "انسخ ملخص للإرسال"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="tactile-btn tactile-btn-primary min-h-[48px] px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
            data-testid="weekly-report-print-button"
          >
            <Printer className="w-4 h-4" /> اطبع / احفظ PDF
          </button>
        </div>
        <p className="w-full text-xs font-bold text-[#5C6370]">
          دي صفحة طباعة HTML: من نافذة الطباعة اختار الطابعة أو «حفظ بتنسيق PDF» — كل طفل في صفحة A4
          واحدة. (مش ملف PDF مولّد على السيرفر، عشان العربي يترسم صح RTL.)
        </p>
      </div>
      {reports.map((r) => (
        <ReportSheet key={r.child.id} r={r} />
      ))}
    </div>
  );
}

export default function WeeklyReportPrintPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="h-96 rounded-3xl bg-[#F2EADB] animate-pulse" />}>
        <PrintBody />
      </Suspense>
    </AppShell>
  );
}
